import { API_BASE_URL, fetchJson } from '../lib/api';

export interface SseParsedEvent {
  event: string;
  data: string;
}

export interface RagSourceItem {
  title: string;
  city: string;
  category: string;
  snippet: string;
  source: string;
  score?: number;
}

export interface CopilotStreamCallbacks {
  onStatus?: (message: string) => void;
  onDelta?: (chunk: string) => void;
  onToken?: (token: string) => void;
  onSources?: (sources: RagSourceItem[]) => void;
  onToolResult?: (toolsUsed: string[]) => void;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface TripContextPayload {
  mode?: 'trip' | 'ideation';
  destination: string;
  days_count: number;
  current_day: number;
  current_slot?: string | null;
  current_stop_name?: string | null;
  current_stop_id?: string | null;
  saved_ideas?: string[];
  suggested_places?: string[];
  traveler_name?: string | null;
  companions?: string | null;
  preferences?: string[];
  start_date?: string | null;
  end_date?: string | null;
  total_budget?: number | null;
  num_people?: number;
  budget_tier?: 'budget' | 'standard' | 'luxury' | null;
  transport_mode?: 'driving' | 'motorcycle' | 'transit' | 'walking';
  active_constraints?: string[];
  trip_memory?: Record<string, string>;
  conversation_history?: Array<{ role: string; content: string }>;
  current_itinerary_state?: Array<Record<string, unknown>>;
}

export interface CopilotSuggestedPoi {
  id: string;
  name: string;
  category: string;
  sub_category?: string | null;
  city?: string | null;
  image_url: string;
  green_score: number;
  rating: number;
  address: string;
  swap_reason: string;
  kg_explanation?: string | null;
  eco_practices?: string[];
  distance_info?: string | null;
  estimated_cost?: number | null;
  price_range_display?: string | null;
  budget_delta?: string | null;
  carbon_saved?: string | null;
  gallery_urls?: string[] | null;
  lat?: number | null;
  lng?: number | null;
  opening_hours_status?: 'ok' | 'closed' | 'outside_hours' | 'unknown' | null;
  opening_hours_warning?: string | null;
  open_range_label?: string | null;
}

export interface CopilotAttachmentPayload {
  type: 'file' | 'link' | 'receipt';
  url?: string;
  file_name?: string;
  mime_type?: string;
  content_base64?: string;
  extracted_text?: string;
}

export interface CopilotChatRequest {
  message: string;
  trip_context: TripContextPayload;
  attachment?: CopilotAttachmentPayload;
}

export interface CopilotExtractedPlace {
  name: string;
  timestamp?: string | null;
  place_type: string;
  context?: string;
  is_specific?: boolean;
  city?: string | null;
  lat?: number | null;
  lng?: number | null;
  source?: string;
}

export interface CopilotReceiptBooking {
  booking_type: string;
  title: string;
  city: string;
  date_str?: string | null;
  checkout_str?: string | null;
  time_str?: string | null;
  estimated_cost_vnd?: number | null;
  confirmation_code?: string | null;
  is_duplicate?: boolean;
  auto_synced_day?: number | null;
}

export interface CopilotChatResponse {
  reply_text: string;
  intent: string;
  intent_category?: 'QA_AND_COMPARE' | 'POI_RECOMMENDATION' | 'ITINERARY_MUTATION' | 'OUT_OF_SCOPE' | string;
  reasoning_trace?: string;
  recommended_poi_ids?: string[];
  detected_constraints?: string[];
  trip_memory?: Record<string, string>;
  fact_check_warning?: string | null;
  target_slot?: string | null;
  suggested_pois: CopilotSuggestedPoi[];
  extracted_places?: CopilotExtractedPlace[];
  receipt_booking?: CopilotReceiptBooking | null;
  action_type: 'replace_stop' | 'add_stop' | 'mutate_itinerary' | 'view_on_map' | 'none' | string;
  next_suggested_prompts?: string[];
  avoid_notice?: string | null;
  green_impact_summary?: string | null;
  budget_impact_summary?: string | null;
  budget_status?: Record<string, unknown> | null;
  route_metrics?: Record<string, unknown> | null;
  fatigue_metrics?: Array<Record<string, unknown>> | null;
  updated_itinerary_state?: Array<Record<string, unknown>> | null;
  updated_days_count?: number | null;
  updated_destination?: string | null;
  mutation_summary?: string[];
  tools_used?: string[];
  sources?: RagSourceItem[];
  session_id?: string | null;
  data?: Record<string, unknown> | null;
  created_at?: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const isString = (value: unknown) => typeof value === 'string';
const isNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value);
const isStrings = (value: unknown) => Array.isArray(value) && value.every(isString);
function optionalFields(value: Record<string, unknown>, keys: string[], check: (item: unknown) => boolean): boolean {
  return keys.every((key) => value[key] == null || check(value[key]));
}

function isSource(value: unknown): boolean {
  return isRecord(value)
    && ['title', 'city', 'category', 'snippet', 'source'].every((key) => isString(value[key]))
    && optionalFields(value, ['score'], isNumber);
}

function isItinerary(value: unknown): boolean {
  if (!Array.isArray(value) || value.length === 0) return false;
  const days = new Set<number>();
  return value.every((day: unknown) => {
    if (!isRecord(day)) return false;
    const number = day.day_number ?? day.day;
    if (typeof number !== 'number' || !Number.isInteger(number) || number < 1 || days.has(number)) return false;
    days.add(number);
    return optionalFields(day, ['day_id', 'title', 'theme', 'focus_city', 'date', 'note', 'routing_type'], isString)
      && optionalFields(day, ['day_number', 'day', 'day_distance_km', 'day_cost_vnd', 'day_carbon_kg'], isNumber)
      && Array.isArray(day.stops) && day.stops.every((stop: unknown) => {
        if (!isRecord(stop) || ![stop.title, stop.name].some((name) => typeof name === 'string' && name.trim().length > 0)) return false;
        return optionalFields(stop, ['stop_id', 'poi_id', 'title', 'name', 'city', 'category', 'address', 'stop_type', 'source', 'comment', 'notes', 'time_slot', 'selection_reason', 'kg_explanation', 'cost_status', 'schedule_status'], isString)
          && optionalFields(stop, ['order', 'sequence', 'duration_minutes', 'duration_mins', 'lat', 'lng', 'latitude', 'longitude', 'green_score', 'cost_vnd', 'travel_time_from_prev_mins', 'travel_distance_from_prev_km'], isNumber)
          && optionalFields(stop, ['start_time', 'end_time'], (time) => typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time));
      });
  });
}

export function validateCopilotResponse(value: unknown): CopilotChatResponse {
  const invalid = () => { throw new Error('Phản hồi AI không đúng cấu trúc; lịch trình hiện tại được giữ nguyên.'); };
  if (!isRecord(value)) return invalid();
  if (!['reply_text', 'intent', 'action_type'].every((key) => isString(value[key]))) return invalid();
  if (!Array.isArray(value.suggested_pois) || !value.suggested_pois.every((poi: unknown) =>
    isRecord(poi) && ['id', 'name', 'category', 'image_url', 'address', 'swap_reason'].every((key) => isString(poi[key]))
      && ['green_score', 'rating'].every((key) => isNumber(poi[key]))
      && optionalFields(poi, ['sub_category', 'city', 'kg_explanation', 'distance_info', 'price_range_display', 'budget_delta', 'carbon_saved', 'opening_hours_status', 'opening_hours_warning', 'open_range_label'], isString)
      && optionalFields(poi, ['lat', 'lng', 'estimated_cost'], isNumber)
      && optionalFields(poi, ['eco_practices', 'gallery_urls'], isStrings))) return invalid();
  if (!optionalFields(value, ['intent_category', 'reasoning_trace', 'fact_check_warning', 'target_slot', 'avoid_notice', 'green_impact_summary', 'budget_impact_summary', 'updated_destination', 'session_id', 'created_at'], isString)
    || !optionalFields(value, ['recommended_poi_ids', 'detected_constraints', 'next_suggested_prompts', 'mutation_summary', 'tools_used'], isStrings)
    || !optionalFields(value, ['trip_memory'], (memory) => isRecord(memory) && Object.values(memory).every(isString))
    || !optionalFields(value, ['sources'], (sources) => Array.isArray(sources) && sources.every(isSource))
    || !optionalFields(value, ['updated_itinerary_state'], isItinerary)
    || !optionalFields(value, ['updated_days_count'], (count) => typeof count === 'number' && Number.isInteger(count) && count > 0)
    || !optionalFields(value, ['budget_status', 'route_metrics', 'data'], isRecord)
    || !optionalFields(value, ['fatigue_metrics'], (items) => Array.isArray(items) && items.every(isRecord))
    || !optionalFields(value, ['extracted_places'], (places) => Array.isArray(places) && places.every((place: unknown) => isRecord(place)
      && isString(place.name) && isString(place.place_type)
      && optionalFields(place, ['timestamp', 'context', 'city', 'source'], isString)
      && optionalFields(place, ['lat', 'lng'], isNumber)
      && optionalFields(place, ['is_specific'], (specific) => typeof specific === 'boolean')))
    || !optionalFields(value, ['receipt_booking'], (booking) => isRecord(booking)
      && ['booking_type', 'title', 'city'].every((key) => isString(booking[key]))
      && optionalFields(booking, ['date_str', 'checkout_str', 'time_str', 'confirmation_code'], isString)
      && optionalFields(booking, ['estimated_cost_vnd', 'auto_synced_day'], isNumber)
      && optionalFields(booking, ['is_duplicate'], (duplicate) => typeof duplicate === 'boolean'))) return invalid();
  return value as unknown as CopilotChatResponse;
}

// One deadline covers fetch, stream reading and the compatibility HTTP fallback.
async function withCopilotSignal<T>(options: { signal?: AbortSignal; timeoutMs?: number }, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort(options.signal?.reason);
  options.signal?.addEventListener('abort', abort, { once: true });
  if (options.signal?.aborted) abort();
  const timer = setTimeout(() => controller.abort(new DOMException('Trợ lý AI phản hồi quá lâu. Vui lòng thử lại.', 'TimeoutError')), options.timeoutMs ?? 60000);
  let onAbort: () => void = () => {};
  try {
    controller.signal.throwIfAborted();
    return await Promise.race([run(controller.signal), new Promise<never>((_, reject) => {
      onAbort = () => reject(controller.signal.reason);
      controller.signal.addEventListener('abort', onAbort, { once: true });
      if (controller.signal.aborted) onAbort();
    })]);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', abort);
    controller.signal.removeEventListener('abort', onAbort);
  }
}

async function postCopilotChat(request: CopilotChatRequest, signal: AbortSignal): Promise<CopilotChatResponse> {
  const result = await fetchJson<unknown>('/trips/copilot/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(request),
    signal,
  });
  signal.throwIfAborted();
  return validateCopilotResponse(result);
}

export async function sendCopilotChat(request: CopilotChatRequest, options: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<CopilotChatResponse> {
  return withCopilotSignal(options, (signal) => postCopilotChat(request, signal));
}

export function createCopilotRequestScope() {
  let active: AbortController | null = null;
  return {
    cancel() { active?.abort(); active = null; },
    start() {
      active?.abort();
      const controller = new AbortController();
      active = controller;
      return {
        signal: controller.signal,
        isCurrent: () => active === controller && !controller.signal.aborted,
        finish: () => { if (active === controller) active = null; },
      };
    },
  };
}

export function parseSseChunkBuffer(buffer: string): {
  events: SseParsedEvent[];
  remainder: string;
} {
  const blocks = buffer.split(/\r?\n\r?\n/);
  const remainder = blocks.pop() ?? '';
  const events: SseParsedEvent[] = [];

  for (const block of blocks) {
    if (!block.trim()) continue;
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const rawLine of block.split(/\r?\n/)) {
      if (rawLine.startsWith('event:')) {
        eventName = rawLine.slice(6).trim();
      } else if (rawLine.startsWith('data:')) {
        dataLines.push(rawLine.slice(5).trimStart());
      }
    }

    if (dataLines.length > 0) {
      events.push({ event: eventName, data: dataLines.join('\n') });
    }
  }

  return { events, remainder };
}

export async function streamCopilotChat(
  request: CopilotChatRequest,
  callbacks?: CopilotStreamCallbacks
): Promise<CopilotChatResponse> {
  return withCopilotSignal(callbacks ?? {}, (signal) => readCopilotStream(request, callbacks, signal));
}

async function readCopilotStream(request: CopilotChatRequest, callbacks: CopilotStreamCallbacks | undefined, signal: AbortSignal): Promise<CopilotChatResponse> {
  const token =
    typeof window !== 'undefined'
      ? localStorage.getItem('access_token') || sessionStorage.getItem('access_token')
      : null;

  const headers = new Headers({
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  });
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}/trips/copilot/chat/stream`, {
    method: 'POST',
    headers,
    body: JSON.stringify(request),
    signal,
  });
  signal.throwIfAborted();

  if (response.status === 404 || response.status === 405) {
    void response.body?.cancel().catch(() => {});
    return await postCopilotChat(request, signal);
  }

  if (!response.ok) {
    throw new Error(`Copilot stream failed with status ${response.status}`);
  }
  if (!response.body) throw new Error('Luồng phản hồi Copilot không có dữ liệu.');

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finalPayload: CopilotChatResponse | null = null;
  let pendingToken: string | null = null;
  const emitText = (text: string) => { callbacks?.onToken?.(text); callbacks?.onDelta?.(text); };
  const cancelReader = () => { void reader.cancel?.().catch(() => {}); };
  signal.addEventListener('abort', cancelReader, { once: true });

  const handleParsedEvents = (events: SseParsedEvent[]) => {
    for (const item of events) {
      signal.throwIfAborted();
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(item.data) as Record<string, unknown>;
      } catch { throw new Error('Dữ liệu streaming AI không phải JSON hợp lệ.'); }
      if (!isRecord(parsed)) throw new Error('Dữ liệu streaming AI không đúng cấu trúc.');
      // Backend sends token then its delta alias. Defer token until we can pair it;
      // same-kind repeated chunks remain untouched (e.g. "rất rất đẹp").
      if (pendingToken !== null) {
        const tokenText = pendingToken;
        pendingToken = null;
        emitText(tokenText);
        if (item.event === 'delta' && parsed.text === tokenText) continue;
      }
      if (item.event === 'status' && typeof parsed.message === 'string') {
        callbacks?.onStatus?.(parsed.message);
      } else if (
        (item.event === 'token' || item.event === 'delta') &&
        typeof parsed.text === 'string'
      ) {
        if (item.event === 'token') pendingToken = parsed.text;
        else emitText(parsed.text);
      } else if (item.event === 'sources' && Array.isArray(parsed.sources) && parsed.sources.every(isSource)) {
        callbacks?.onSources?.(parsed.sources as RagSourceItem[]);
      } else if (item.event === 'tool_result' && isStrings(parsed.tools_used)) {
        callbacks?.onToolResult?.(parsed.tools_used as string[]);
      } else if (item.event === 'complete' || item.event === 'done') {
        finalPayload = validateCopilotResponse(parsed);
      } else if (item.event === 'error') {
        throw new Error(
          typeof parsed.detail === 'string'
            ? parsed.detail
            : 'Không thể xử lý yêu cầu Copilot lúc này.'
        );
      }
    }
  };

  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const parsedChunk = parseSseChunkBuffer(buffer);
      buffer = parsedChunk.remainder;
      handleParsedEvents(parsedChunk.events);
    }

    if (buffer.trim()) {
      const trailing = parseSseChunkBuffer(`${buffer}\n\n`);
      handleParsedEvents(trailing.events);
    }

    if (!finalPayload) {
      throw new Error('Luồng phản hồi Copilot kết thúc trước khi hoàn tất.');
    }
    signal.throwIfAborted();
    if (pendingToken !== null) emitText(pendingToken);
    return finalPayload;
  } finally {
    signal.removeEventListener('abort', cancelReader);
    cancelReader();
    try { reader.releaseLock?.(); } catch { /* An aborted read may still be settling. */ }
  }
}
