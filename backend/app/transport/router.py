from fastapi import APIRouter, Depends, Request

from app.auth.dependencies import get_current_user_id
from app.transport.schemas import TransportPreviewRequest, TransportPreviewResponse
from app.transport.service import build_transport_preview
from app.rate_limit import route_computation_limit

router = APIRouter(prefix="/transport", tags=["Transport"])


async def _limit_preview(request: Request, user_id: str = Depends(get_current_user_id)) -> None:
    await route_computation_limit(request)


@router.post("/preview", response_model=TransportPreviewResponse, dependencies=[Depends(_limit_preview)])
def preview_transport(
    payload: TransportPreviewRequest,
    _user_id: str = Depends(get_current_user_id),
) -> TransportPreviewResponse:
    """Calculate current road-route legs for one itinerary alternative without applying changes."""
    return build_transport_preview(payload)
