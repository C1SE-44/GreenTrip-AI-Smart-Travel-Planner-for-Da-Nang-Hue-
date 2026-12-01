import json
from typing import Any

from app.db.postgres import SQLiteConnectionWrapper, get_connection
from app.pois.explanation_repository import fetch_local_authentic_poi_ids
from app.pois.model import POI
from app.pois.price_normalizer import normalize_poi_price_display
from app.pois.weights import (
    HAN_RIVER_WEST_MAX_LNG,
    LOCAL_AUTHENTIC_MAX_POPULARITY,
    ParsedSliderWeights,
)


CITY_ALIAS_MAP: dict[str, str] = {
    "da nang": "DANANG",
    "danang": "DANANG",
    "đà nẵng": "DANANG",
    "hue": "HUE",
    "huế": "HUE",
}

CATEGORY_ALIAS_MAP: dict[str, list[str]] = {
    "di-tich": ["Di tích lịch sử và văn hóa", "Tâm linh và chùa thiền"],
    "di tích": ["Di tích lịch sử và văn hóa", "Tâm linh và chùa thiền"],
    "canh-quan": ["Cảnh quan và thiên nhiên"],
    "cảnh quan": ["Cảnh quan và thiên nhiên"],
    "chua": ["Tâm linh và chùa thiền"],
    "chùa": ["Tâm linh và chùa thiền"],
    "tam-linh": ["Tâm linh và chùa thiền"],
    "tâm linh": ["Tâm linh và chùa thiền"],
    "quan-an": ["Ẩm thực và quán ăn", "Quán cafe giải khát"],
    "quán ăn": ["Ẩm thực và quán ăn", "Quán cafe giải khát"],
    "am-thuc": ["Ẩm thực và quán ăn"],
    "ẩm thực": ["Ẩm thực và quán ăn"],
    "cafe": ["Quán cafe giải khát"],
    "cà phê": ["Quán cafe giải khát"],
    "giai-tri": ["Cảnh quan và thiên nhiên"],
    "bao-tang": ["Di tích lịch sử và văn hóa"],
    "luu-tru": ["Lưu trú và nghỉ dưỡng"],
    "lưu trú": ["Lưu trú và nghỉ dưỡng"],
    "luu tru": ["Lưu trú và nghỉ dưỡng"],
    "stays": ["Lưu trú và nghỉ dưỡng"],
    "stay": ["Lưu trú và nghỉ dưỡng"],
    "homestay": ["Lưu trú và nghỉ dưỡng"],
    "khach-san": ["Lưu trú và nghỉ dưỡng"],
    "khách sạn": ["Lưu trú và nghỉ dưỡng"],
}


GREEN_TRANSIT_SQL_PATTERN: str = (
    r"(transit|bus|bike|bicycle|walk|pedestrian|electric|\yev\y|"
    r"xe buýt|xe đạp|đi bộ|xe điện|giao thông xanh)"
)


def get_poi_identity(poi_id: str) -> dict[str, Any] | None:
    """Read only a POI identifier and its available active-status fields."""
    with get_connection() as connection:
        is_sqlite = hasattr(connection, "_conn") or type(connection).__name__ == "SQLiteConnectionWrapper"
        with connection.cursor() as cursor:
            if is_sqlite:
                cursor.execute("PRAGMA table_info(pois)")
                columns = {str(row[1]) for row in cursor.fetchall()}
            else:
                cursor.execute(
                    """SELECT column_name FROM information_schema.columns
                       WHERE table_schema = 'public' AND table_name = %s""",
                    ("pois",),
                )
                columns = {str(row[0]) for row in cursor.fetchall()}

        id_column = "poi_id" if "poi_id" in columns else "id" if "id" in columns else None
        if id_column is None:
            raise RuntimeError("public.pois has no supported identifier column")
        active_expression = "p.is_active" if "is_active" in columns else "NULL"
        status_expression = "p.status" if is_sqlite else "p.status::text"
        if "status" not in columns:
            status_expression = "NULL" if is_sqlite else "NULL::text"
        with connection.cursor() as cursor:
            cursor.execute(
                f"""SELECT {active_expression} AS is_active, {status_expression} AS status
                    FROM public.pois AS p
                    WHERE CAST(p.{id_column} AS TEXT) = %s
                    LIMIT 1""",
                (str(poi_id),),
            )
            row = cursor.fetchone()

    if row is None:
        return None
    is_active = row[0]
    if isinstance(is_active, (int, float)) and is_active in (0, 1):
        is_active = bool(is_active)
    elif isinstance(is_active, str) and is_active.strip().casefold() in {"true", "false", "1", "0"}:
        is_active = is_active.strip().casefold() in {"true", "1"}
    return {"is_active": is_active, "status": row[1]}


def _parse_local_json(value: Any) -> Any:
    if not isinstance(value, str):
        return value
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return None


def _list_local_sqlite_pois(
    connection: SQLiteConnectionWrapper,
    *,
    limit: int,
    offset: int,
    category: str | None,
    city: str | None,
    sub_category: str | None,
    cuisine: str | None,
    budget_tier: str | None,
    weights: ParsedSliderWeights | None,
) -> tuple[list[POI], int]:
    """Serve the public catalogue from the intentionally smaller local SQLite schema."""
    where = ["(p.is_active IS NULL OR p.is_active = 1)"]
    params: list[Any] = []
    if category and category.strip().casefold() not in {"", "all"}:
        aliases = CATEGORY_ALIAS_MAP.get(category.strip().casefold())
        if aliases:
            where.append("c.name IN (" + ", ".join(["%s"] * len(aliases)) + ")")
            params.extend(aliases)
        else:
            where.append("c.name ILIKE %s")
            params.append(f"%{category.strip()}%")
    if city and city.strip().casefold() not in {"", "all"}:
        city_alias = CITY_ALIAS_MAP.get(city.strip().casefold())
        city_names = {"DANANG": ("Da Nang", "Đà Nẵng"), "HUE": ("Hue", "Huế")}.get(city_alias or "")
        if city_names:
            where.append("(" + " OR ".join(["ci.name ILIKE %s"] * len(city_names)) + ")")
            params.extend(f"%{name}%" for name in city_names)
        else:
            where.append("ci.name ILIKE %s")
            params.append(f"%{city.strip()}%")
    if sub_category and sub_category.strip().casefold() not in {"", "all"}:
        where.append("p.sub_category = %s")
        params.append(sub_category.strip())
    if cuisine and cuisine.strip().casefold() not in {"", "all"}:
        where.append("p.cuisine = %s")
        params.append(cuisine.strip())
    if budget_tier and budget_tier.strip().casefold() not in {"", "all"}:
        # Local seed data has estimated_cost but no normalized budget_tier column.
        cost_limits = {"$": (0, 100000), "$$": (100000, 400000), "$$$": (400000, 1000000), "$$$$": (1000000, float("inf"))}
        limits = cost_limits.get(budget_tier.strip())
        if limits:
            where.append("p.estimated_cost >= %s AND p.estimated_cost < %s")
            params.extend((limits[0], limits[1]))
    if weights is not None and weights.is_filtering_active:
        if weights.min_eco_score > 0:
            where.append("(CASE WHEN p.green_score <= 1 THEN p.green_score * 100 ELSE p.green_score END) >= %s")
            params.append(float(weights.min_eco_score))
        if weights.max_budget is not None:
            where.append("p.estimated_cost <= %s")
            params.append(float(weights.max_budget))
        if weights.eco_certified_only:
            where.append("(CASE WHEN p.green_score <= 1 THEN p.green_score * 100 ELSE p.green_score END) >= 75")
        if weights.local_authentic_only:
            # The local schema carries no verified local-business flag; avoid inventing one.
            where.append("1 = 0")
    where_sql = " AND ".join(where)
    saved_count_expression = "COALESCE(saved_counts.saved_count, 0)"
    cursor = connection.cursor()
    try:
        cursor.execute(
            """
            SELECT p.poi_id, p.name, c.name, p.description, p.latitude, p.longitude,
                   p.address, ci.name, p.estimated_cost, NULL, p.satisfaction_score,
                   p.green_score, NULL, NULL, p.image_url, p.gallery_urls, p.sub_category,
                   p.cuisine, NULL, NULL, NULL, NULL, p.ai_metadata, NULL, NULL, NULL,
                   p.opening_hours, NULL, """ + saved_count_expression + """, p.popularity_score
            FROM public.pois p
            JOIN public.poi_categories c ON c.category_id = p.category_id
            JOIN public.cities ci ON ci.city_id = p.city_id
            LEFT JOIN (
                SELECT poi_id, COUNT(DISTINCT user_id) AS saved_count
                FROM public.saved_place_collection_items GROUP BY poi_id
            ) AS saved_counts ON saved_counts.poi_id = p.poi_id
            WHERE """ + where_sql + " ORDER BY p.name ASC, p.poi_id ASC LIMIT %s OFFSET %s",
            tuple(params + [limit, offset]),
        )
        rows = cursor.fetchall()
        cursor.execute(
            """
            SELECT COUNT(*)
            FROM public.pois p
            JOIN public.poi_categories c ON c.category_id = p.category_id
            JOIN public.cities ci ON ci.city_id = p.city_id
            WHERE """ + where_sql,
            tuple(params),
        )
        total = int((cursor.fetchone() or (0,))[0] or 0)
    finally:
        cursor.close()

    items: list[POI] = []
    for row in rows:
        values = list(row)
        values[15] = _parse_local_json(values[15])
        values[22] = _parse_local_json(values[22])
        values[26] = _parse_local_json(values[26])
        poi = POI(*values)
        metadata = poi.ai_metadata
        if isinstance(metadata, dict) and metadata.get("price_range_display"):
            price = normalize_poi_price_display(
                poi_name=poi.name,
                category=poi.category,
                sub_category=poi.sub_category,
                raw_price_display=str(metadata["price_range_display"]),
                estimated_cost=poi.estimated_cost,
            )
            if price != metadata.get("price_range_display"):
                poi = POI(**{**poi.__dict__, "ai_metadata": {**metadata, "price_range_display": price}})
        items.append(poi)
    return items, total


def list_pois(
    limit: int,
    offset: int,
    category: str | None = None,
    city: str | None = None,
    sub_category: str | None = None,
    cuisine: str | None = None,
    budget_tier: str | None = None,
    weights: ParsedSliderWeights | None = None,
) -> tuple[list[POI], int]:
    with get_connection() as connection:
        if isinstance(connection, SQLiteConnectionWrapper):
            return _list_local_sqlite_pois(
                connection,
                limit=limit,
                offset=offset,
                category=category,
                city=city,
                sub_category=sub_category,
                cuisine=cuisine,
                budget_tier=budget_tier,
                weights=weights,
            )
        where_clauses: list[str] = []
        params: list[Any] = []

        if category and category.strip().casefold() not in {"all", ""}:
            cat_norm = category.strip().casefold()
            if cat_norm in CATEGORY_ALIAS_MAP:
                where_clauses.append("c.name = ANY(%s)")
                params.append(CATEGORY_ALIAS_MAP[cat_norm])
            else:
                where_clauses.append("c.name ILIKE %s")
                params.append(f"%{category.strip()}%")

        if city and city.strip().casefold() not in {"all", ""}:
            city_norm = city.strip().casefold()
            if city_norm in CITY_ALIAS_MAP:
                where_clauses.append("ci.code = %s")
                params.append(CITY_ALIAS_MAP[city_norm])
            else:
                where_clauses.append("ci.name ILIKE %s")
                params.append(f"%{city.strip()}%")

        if sub_category and sub_category.strip().casefold() not in {"all", ""}:
            where_clauses.append("p.sub_category = %s")
            params.append(sub_category.strip())

        if cuisine and cuisine.strip().casefold() not in {"all", ""}:
            where_clauses.append("p.cuisine = %s")
            params.append(cuisine.strip())

        if budget_tier and budget_tier.strip().casefold() not in {"all", ""}:
            where_clauses.append("p.budget_tier = %s")
            params.append(budget_tier.strip())

        if weights is not None and weights.is_filtering_active:
            if weights.min_eco_score > 0:
                where_clauses.append(
                    "(CASE WHEN p.green_score IS NULL THEN 0.0 "
                    "WHEN p.green_score <= 1.0 THEN p.green_score::float * 100.0 "
                    "ELSE p.green_score::float END) >= %s"
                )
                params.append(float(weights.min_eco_score))

            if weights.max_budget is not None and not (
                budget_tier and budget_tier.strip().casefold() not in {"all", ""}
            ):
                where_clauses.append(
                    "("
                    "CASE "
                    "WHEN p.estimated_cost IS NOT NULL THEN p.estimated_cost::float "
                    "WHEN LOWER(TRIM(COALESCE(p.budget_tier, ''))) = 'free' THEN 0.0 "
                    "WHEN TRIM(COALESCE(p.budget_tier, '')) = '$' THEN 100000.0 "
                    "WHEN TRIM(COALESCE(p.budget_tier, '')) = '$$' THEN 400000.0 "
                    "WHEN TRIM(COALESCE(p.budget_tier, '')) = '$$$' THEN 1000000.0 "
                    "WHEN TRIM(COALESCE(p.budget_tier, '')) = '$$$$' THEN 1500000.0 "
                    "ELSE NULL END"
                    ") <= %s"
                )
                params.append(float(weights.max_budget))

            if weights.eco_certified_only:
                where_clauses.append(
                    "((CASE WHEN p.green_score IS NULL THEN 0.0 "
                    "WHEN p.green_score <= 1.0 THEN p.green_score::float * 100.0 "
                    "ELSE p.green_score::float END) >= 75.0 "
                    "OR COALESCE(array_length(p.eco_features, 1), 0) > 0)"
                )

            if weights.green_transit_only:
                where_clauses.append(
                    "("
                    "array_to_string(COALESCE(p.eco_features, ARRAY[]::text[]), ' ') ~* %s "
                    "OR (p.ai_metadata->'green_transit') = 'true'::jsonb "
                    "OR ("
                    "jsonb_typeof(p.ai_metadata->'carbon_footprint_score') = 'number' "
                    "AND (p.ai_metadata->>'carbon_footprint_score')::float >= 75.0"
                    ")"
                    ")"
                )
                params.append(GREEN_TRANSIT_SQL_PATTERN)

            if weights.local_authentic_only:
                where_clauses.append("COALESCE(p.is_local_business, FALSE) = TRUE")
                neo4j_local_ids = sorted(fetch_local_authentic_poi_ids())
                quality_expr = (
                    "(CASE WHEN p.green_score IS NULL THEN 0.0 "
                    "WHEN p.green_score <= 1.0 THEN p.green_score::float * 100.0 "
                    "ELSE p.green_score::float END) >= 70.0 "
                    "OR p.local_business_type IN ('craft_workshop', 'eco_lodge', 'homestay')"
                )
                if neo4j_local_ids:
                    where_clauses.append(f"({quality_expr} OR p.poi_id::text = ANY(%s))")
                    params.append(neo4j_local_ids)
                else:
                    where_clauses.append(f"({quality_expr})")

                where_clauses.append(
                    "("
                    "CASE "
                    "WHEN ci.code = 'DANANG' AND c.name IN ('Ẩm thực và quán ăn', 'Quán cafe giải khát') THEN "
                    "(ST_X(p.geom::geometry) < %s AND COALESCE(p.popularity_score::float, 3.0) <= %s) "
                    "ELSE "
                    "(p.local_business_type = 'craft_workshop' OR COALESCE(p.popularity_score::float, 3.0) <= %s) "
                    "END"
                    ")"
                )
                params.extend(
                    [
                        float(HAN_RIVER_WEST_MAX_LNG),
                        float(LOCAL_AUTHENTIC_MAX_POPULARITY),
                        float(LOCAL_AUTHENTIC_MAX_POPULARITY),
                    ]
                )

        where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""

        craft_first_sql = "CASE WHEN p.local_business_type = 'craft_workshop' THEN 0 ELSE 1 END ASC"
        han_west_first_sql = (
            f"CASE WHEN ci.code = 'DANANG' AND ST_X(p.geom::geometry) < {float(HAN_RIVER_WEST_MAX_LNG)} "
            "THEN 0 ELSE 1 END ASC"
        )
        low_crowd_sql = "COALESCE(p.popularity_score::float, 3.0) ASC"

        if weights is not None and weights.is_ranking_active:
            green_norm_sql = (
                "(CASE WHEN p.green_score IS NULL THEN 0.5 "
                "WHEN p.green_score < 0 THEN 0.0 "
                "WHEN p.green_score <= 1.0 THEN p.green_score::float "
                "ELSE LEAST(1.0, p.green_score::float / 100.0) END)"
            )
            budget_norm_sql = (
                "(CASE WHEN p.estimated_cost IS NOT NULL THEN "
                "GREATEST(0.0, 1.0 - LEAST(GREATEST(0.0, p.estimated_cost::float), 1000000.0) / 1000000.0) "
                "WHEN LOWER(TRIM(COALESCE(p.budget_tier, ''))) = 'free' THEN 1.0 "
                "WHEN TRIM(COALESCE(p.budget_tier, '')) = '$' THEN 0.9 "
                "WHEN TRIM(COALESCE(p.budget_tier, '')) = '$$' THEN 0.65 "
                "WHEN TRIM(COALESCE(p.budget_tier, '')) = '$$$' THEN 0.3 "
                "WHEN TRIM(COALESCE(p.budget_tier, '')) = '$$$$' THEN 0.0 "
                "ELSE 0.5 END)"
            )
            w_g = float(weights.normalized_green_weight)
            w_b = float(weights.normalized_budget_weight)
            if weights.local_authentic_only:
                order_by_sql = (
                    f"ORDER BY {craft_first_sql}, {han_west_first_sql}, "
                    f"({w_g} * {green_norm_sql} + {w_b} * {budget_norm_sql}) DESC, "
                    f"{low_crowd_sql}, p.name ASC, p.poi_id ASC"
                )
            else:
                order_by_sql = (
                    f"ORDER BY ({w_g} * {green_norm_sql} + {w_b} * {budget_norm_sql}) DESC, p.name ASC, p.poi_id ASC"
                )
        elif weights is not None and weights.local_authentic_only:
            green_norm_sql = (
                "(CASE WHEN p.green_score IS NULL THEN 0.5 "
                "WHEN p.green_score < 0 THEN 0.0 "
                "WHEN p.green_score <= 1.0 THEN p.green_score::float "
                "ELSE LEAST(1.0, p.green_score::float / 100.0) END)"
            )
            order_by_sql = (
                f"ORDER BY {craft_first_sql}, {han_west_first_sql}, {green_norm_sql} DESC, "
                f"{low_crowd_sql}, p.name ASC, p.poi_id ASC"
            )
        else:
            order_by_sql = "ORDER BY p.name ASC, p.poi_id ASC"

        with connection.cursor() as cursor:
            query = f"""
                SELECT
                    p.poi_id::text AS id,
                    p.name,
                    c.name AS category,
                    p.description,
                    ST_Y(p.geom::geometry) AS latitude,
                    ST_X(p.geom::geometry) AS longitude,
                    p.address,
                    ci.name AS city,
                    p.estimated_cost::float AS estimated_cost,
                    p.average_visit_minutes AS average_visit_minutes,
                    p.satisfaction_score::float AS satisfaction_score,
                    p.green_score AS green_score,
                    p.is_local_business AS is_local_business,
                    p.local_business_type AS local_business_type,
                    p.image_url AS image_url,
                    p.gallery_urls AS gallery_urls,
                    p.sub_category AS sub_category,
                    p.cuisine AS cuisine,
                    p.budget_tier AS budget_tier,
                    p.vibes AS vibes,
                    p.best_time AS best_time,
                    p.eco_features AS eco_features,
                    p.ai_metadata AS ai_metadata,
                    p.phone_number AS phone_number,
                    p.website_url AS website_url,
                    p.social_links AS social_links,
                    p.opening_hours AS opening_hours,
                    p.email AS email,
                    COALESCE(saved_counts.saved_count, 0) AS saved_count,
                    p.popularity_score::float AS popularity_score
                FROM public.pois p
                JOIN public.poi_categories c ON p.category_id = c.category_id
                JOIN public.cities ci ON p.city_id = ci.city_id AND p.is_active IS TRUE
                LEFT JOIN (
                    SELECT
                        i.poi_id,
                        COUNT(DISTINCT c.user_id)::int AS saved_count
                    FROM public.saved_place_collection_items AS i
                    JOIN public.saved_place_collections AS c
                      ON c.collection_id = i.collection_id
                     AND c.user_id = i.user_id
                    GROUP BY i.poi_id
                ) AS saved_counts ON saved_counts.poi_id = p.poi_id
                {where_sql}
                {order_by_sql}
                LIMIT %s OFFSET %s
            """
            cursor.execute(query, tuple(params + [limit, offset]))
            rows = cursor.fetchall()

        with connection.cursor() as cursor:
            count_query = f"""
                SELECT COUNT(*)
                FROM public.pois p
                JOIN public.poi_categories c ON p.category_id = c.category_id
                JOIN public.cities ci ON p.city_id = ci.city_id AND p.is_active IS TRUE
                {where_sql}
            """
            cursor.execute(count_query, tuple(params))
            count_row = cursor.fetchone()

    if count_row is None:
        raise RuntimeError("POI count query returned no result.")

    items: list[POI] = []
    for row in rows:
        poi = POI(*row)
        raw_meta = poi.ai_metadata
        if isinstance(raw_meta, dict) and raw_meta.get("price_range_display"):
            normalized_price = normalize_poi_price_display(
                poi_name=poi.name,
                category=poi.category,
                sub_category=poi.sub_category,
                raw_price_display=str(raw_meta["price_range_display"]),
                estimated_cost=poi.estimated_cost,
            )
            if normalized_price != raw_meta.get("price_range_display"):
                poi = POI(
                    **{
                        **poi.__dict__,
                        "ai_metadata": {**raw_meta, "price_range_display": normalized_price},
                    }
                )
        items.append(poi)
    return items, int(count_row[0])
