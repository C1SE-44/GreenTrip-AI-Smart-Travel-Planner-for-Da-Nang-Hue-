import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Leaf,
  Luggage,
  Map as MapIcon,
  Plus,
  ReceiptText,
  RotateCcw,
  Star,
  Wallet,
} from 'lucide-react';
import { normalizeCategory, normalizeCity, type Poi } from '@/data/pois';
import { AppModalShell, AppPillButton } from '@/components/ui';
import PoiImage from '@/components/ui/PoiImage';
import GreenBotAvatar from '@/components/ui/GreenBotAvatar';
import PoiMap from '@/components/poi/PoiMap';
import ExplanationModal from '@/components/poi/ExplanationModal';
import RagSourceList from '@/components/planner/RagSourceList';
import AiStreamingShell from '@/components/planner/AiStreamingShell';
import AiPromptComposer from './AiPromptComposer';
import {
  streamCopilotChat,
  createCopilotRequestScope,
  type CopilotExtractedPlace,
  type CopilotReceiptBooking,
  type CopilotSuggestedPoi,
  type RagSourceItem,
} from '@/services/copilotService';
import { extractTripIntentFromPrompt } from '@/utils/vietnamesePromptExtractor';
import {
  deriveOnboardingDefaults,
  ONBOARDING_UPDATED_EVENT,
  readOnboardingProfile,
} from '@/utils/onboardingProfile';

function getInitialOnboardingMemory(): Record<string, string> {
  const onboarding = deriveOnboardingDefaults(readOnboardingProfile());
  return {
    assistant_tone: onboarding.personality,
    ...(onboarding.city ? { origin_city: onboarding.city } : {}),
  };
}

function getInitialOnboardingConstraints(): string[] {
  const onboarding = deriveOnboardingDefaults(readOnboardingProfile());
  return /ăn chay|thuần chay/i.test(onboarding.preferenceText) ? ['vegetarian'] : [];
}
import { FormattedCopilotMessage, type CopilotAttachmentSummary } from './TripOverviewView';
import { humanizeCopilotLine, sanitizeCopilotReplyText } from './copilotMessageMarkdown';
import ChatAttachmentMenu, { AttachmentThumbnail, StagedAttachmentChip } from './ChatAttachmentMenu';
import {
  fileToReadyAttachment,
  getAttachmentPlaceholder,
  getDefaultAttachmentPrompt,
  getPoiGreenScoreExplanation,
  sanitizeQuickReplyChips,
  toAttachmentSummary,
  type ReadyAttachment,
} from './chatAttachmentUtils';
import type { CopilotDayOutline, CopilotTripMessage } from './copilotTripData';

function ChatPoiCarousel({ children }: { children: React.ReactNode }) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canScroll, setCanScroll] = useState({ left: false, right: false });
  const updateScroll = () => {
    const scroller = scrollerRef.current;
    if (scroller) {
      setCanScroll({ left: scroller.scrollLeft > 2, right: scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 2 });
    }
  };
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const observer = new ResizeObserver(updateScroll);
    observer.observe(scroller);
    updateScroll();
    return () => observer.disconnect();
  }, [children]);
  const scrollByAmount = (delta: number) => {
    scrollerRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };
  return (
    <div className="relative group/carousel">
      {canScroll.left && <button
        type="button"
        onClick={() => scrollByAmount(-240)}
        aria-label="Xem địa điểm trước"
        className="hidden sm:inline-flex absolute left-1.5 top-[42%] -translate-y-1/2 z-20 h-8 w-8 items-center justify-center rounded-full bg-white/95 text-[#1D1D1F] shadow-md ring-1 ring-black/[0.08] hover:bg-white transition opacity-85 hover:opacity-100 cursor-pointer"
      >
        <ChevronLeft size={16} aria-hidden="true" />
      </button>}
      <div
        ref={scrollerRef}
        onScroll={updateScroll}
        className="flex gap-3 overflow-x-auto auto-hide-scrollbar pb-2 px-0.5 snap-x scroll-smooth"
      >
        {children}
      </div>
      {canScroll.right && <button
        type="button"
        onClick={() => scrollByAmount(240)}
        aria-label="Xem thêm địa điểm"
        className="hidden sm:inline-flex absolute right-1.5 top-[42%] -translate-y-1/2 z-20 h-8 w-8 items-center justify-center rounded-full bg-white/95 text-[#1D1D1F] shadow-md ring-1 ring-black/[0.08] hover:bg-white transition opacity-85 hover:opacity-100 cursor-pointer"
      >
        <ChevronRight size={16} aria-hidden="true" />
      </button>}
    </div>
  );
}

interface ItineraryPreviewStop {
  order?: number;
  poi_id?: string;
  name?: string;
  category?: string;
  green_score?: number;
  time_slot?: string;
  cost_vnd?: number;
  selection_reason?: string;
  kg_explanation?: string;
  lat?: number;
  lng?: number;
  address?: string;
  travel_time_from_prev_mins?: number;
  travel_distance_from_prev_km?: number;
  cost_status?: string;
  schedule_status?: string;
}

interface ItineraryPreviewDay {
  day_number?: number;
  day?: number;
  theme?: string;
  focus_city?: string;
  day_distance_km?: number;
  day_cost_vnd?: number;
  day_carbon_kg?: number;
  routing_type?: string;
  stops?: ItineraryPreviewStop[];
}

interface IdeationMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  attachment?: CopilotAttachmentSummary;
  suggestedPois?: CopilotSuggestedPoi[];
  extractedPlaces?: CopilotExtractedPlace[];
  receiptBooking?: CopilotReceiptBooking | null;
  nextSuggestedPrompts?: string[];
  avoidNotice?: string | null;
  greenImpactSummary?: string | null;
  budgetImpactSummary?: string | null;
  sources?: RagSourceItem[];
  toolsUsed?: string[];
  updatedItineraryState?: ItineraryPreviewDay[];
  mutationSummary?: string[];
}

export interface IdeationChatViewProps {
  allPois: Poi[];
  currentUserName?: string | null;
  initialPrompt?: string | null;
  onConsumedInitialPrompt?: () => void;
  onCreateTripFromIdea: (payload: {
    initialPrompt: string;
    selectedPoiIds: string[];
    chatHistory: CopilotTripMessage[];
    itineraryOutline?: CopilotDayOutline[];
  }) => void;
  onSaveIdeasToTrip?: (poiIds: string[], label?: string) => void;
}

const STORAGE_KEY = 'greentrip_ideation_chat_v1';

const STARTER_PROMPTS = [
  'Tháng 11 đi Đà Nẵng – Huế thời tiết thế nào, có hay mưa không?',
  'Đặc sản nhất định phải thử ở Đà Nẵng và Huế là gì?',
  'Nên đi Đà Nẵng – Huế mấy ngày thì vừa đẹp cho 2 người?',
  'Gợi ý trải nghiệm du lịch xanh ít đông đúc ở miền Trung?',
];

function nowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function deriveChatTitle(messages: IdeationMessage[]): string {
  const firstUser = messages.find((m) => m.sender === 'user')?.text.trim();
  if (!firstUser) return 'Trò chuyện mới';
  const clean = firstUser.replace(/\s+/g, ' ');
  return clean.length > 44 ? `${clean.slice(0, 44).trim()}…` : clean;
}

function mapSuggestedToPoi(s: CopilotSuggestedPoi, allPois: Poi[]): Poi | null {
  const existing = allPois.find((p) => p.id === s.id || p.name.toLowerCase() === s.name.toLowerCase());
  if (existing) return existing;
  if (typeof s.lat !== 'number' || typeof s.lng !== 'number') return null;
  const city = s.city?.toLowerCase().includes('huế') || s.city?.toLowerCase().includes('hue') ? 'Huế' : 'Đà Nẵng';
  return {
    id: s.id,
    name: s.name,
    category: 'canh-quan',
    city,
    lat: s.lat,
    lng: s.lng,
    address: s.address,
    image: s.image_url,
    description: s.kg_explanation || s.swap_reason,
    rating: s.rating || 4.7,
    visitDuration: '1–2 giờ',
    isGreen: s.green_score >= 75,
    ecoScore: s.green_score || 85,
    estimatedCost: s.estimated_cost ?? 0,
  };
}

function ItineraryPreviewCard({
  days,
  selectedPoiIds,
  onTogglePoi,
  onSelectAllStops,
  onCreateTrip,
  onSaveStopsToTrip,
}: {
  days: ItineraryPreviewDay[];
  selectedPoiIds: string[];
  onTogglePoi: (poiId: string) => void;
  onSelectAllStops: (stopIds: string[]) => void;
  onCreateTrip: (stopIds: string[]) => void;
  onSaveStopsToTrip?: (stopIds: string[], label: string) => void;
}) {
  const [openDays, setOpenDays] = useState<Record<number, boolean>>(() => {
    const init: Record<number, boolean> = {};
    days.forEach((_, idx) => {
      init[idx] = true;
    });
    return init;
  });

  const allStopIds = useMemo(() => {
    const ids: string[] = [];
    days.forEach((d) => {
      d.stops?.forEach((s) => {
        if (s.poi_id) ids.push(s.poi_id);
      });
    });
    return ids;
  }, [days]);

  const selectedSet = useMemo(() => new Set(selectedPoiIds), [selectedPoiIds]);

  return (
    <div className="w-full bg-linear-to-br from-emerald-50/60 to-neutral-50/80 border border-emerald-200/90 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 pb-3">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-lg bg-emerald-800 text-white flex items-center justify-center shadow-2xs">
            <Calendar size={16} />
          </span>
          <div>
            <h4 className="text-sm font-bold text-neutral-950 flex items-center gap-2">
              Lịch trình Du lịch Xanh Đề xuất
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-semibold">
                {days.length} ngày
              </span>
            </h4>
            <p className="text-xs text-neutral-600">
              Đã tối ưu hóa thứ tự di chuyển, thời gian mở cửa & phát thải CO2
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectAllStops(allStopIds)}
            className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 px-3 py-1.5 rounded-lg border border-emerald-300 bg-white hover:bg-emerald-50 transition cursor-pointer"
          >
            Lưu tất cả {allStopIds.length} điểm
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {days.map((dayItem, dayIdx) => {
          const dayNum = dayItem.day_number || dayItem.day || dayIdx + 1;
          const isOpen = openDays[dayIdx] !== false;
          return (
            <div
              key={dayIdx}
              className="bg-white rounded-xl border border-neutral-200/80 overflow-hidden shadow-2xs"
            >
              <button
                type="button"
                onClick={() =>
                  setOpenDays((prev) => ({ ...prev, [dayIdx]: !isOpen }))
                }
                className="w-full px-4 py-3 flex items-center justify-between bg-neutral-50/70 hover:bg-neutral-100/70 transition text-left cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-neutral-900 text-white text-xs font-bold">
                    Ngày {dayNum}
                  </span>
                  <span className="text-xs font-bold text-neutral-900">
                    {dayItem.theme || `Khám phá ${dayItem.focus_city || 'điểm đến'}`}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs text-neutral-600 shrink-0 whitespace-nowrap">
                  {dayItem.day_distance_km !== undefined && (
                    <span className="whitespace-nowrap">{dayItem.day_distance_km} km</span>
                  )}
                  {dayItem.day_cost_vnd !== undefined && dayItem.day_cost_vnd > 0 && (
                    <span className="font-medium text-neutral-800 whitespace-nowrap">
                      ~{dayItem.day_cost_vnd.toLocaleString('vi-VN')} đ
                    </span>
                  )}
                  {dayItem.day_carbon_kg !== undefined && (
                    <span className="inline-flex items-center gap-1 text-emerald-800 font-medium whitespace-nowrap">
                      <Leaf size={11} />
                      {dayItem.day_carbon_kg} kg CO2
                    </span>
                  )}
                  {isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </div>
              </button>

              {isOpen && (
                <div className="p-3 sm:p-4 divide-y divide-neutral-100">
                  {dayItem.stops && dayItem.stops.length > 0 ? (
                    dayItem.stops.map((stop, sIdx) => {
                      const isSaved = stop.poi_id ? selectedSet.has(stop.poi_id) : false;
                      return (
                        <div
                          key={sIdx}
                          className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
                        >
                          <div className="flex items-start gap-2.5">
                            <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                              {stop.order || sIdx + 1}
                            </span>
                            <div className="space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-neutral-950">
                                  {stop.name}
                                </span>
                                {stop.time_slot && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-neutral-100 text-neutral-700 text-[11px] font-medium">
                                    <Clock size={10} />
                                    {stop.time_slot}
                                  </span>
                                )}
                                {Boolean(stop.travel_time_from_prev_mins && stop.travel_time_from_prev_mins > 0) && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-blue-50 text-blue-800 border border-blue-200/60 text-[11px] font-medium">
                                    ~{stop.travel_time_from_prev_mins}p ({stop.travel_distance_from_prev_km} km)
                                  </span>
                                )}
                                {stop.green_score !== undefined && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-800 border border-emerald-200/60 text-[11px] font-semibold">
                                    <Leaf size={10} />
                                    {stop.green_score}/100
                                  </span>
                                )}
                                {stop.cost_vnd !== undefined && (
                                  <span className="inline-flex items-center px-1.5 py-0.2 rounded bg-amber-50 text-amber-900 border border-amber-200/60 text-[11px] font-medium">
                                    {stop.cost_vnd === 0 ? 'Miễn phí' : `~${stop.cost_vnd.toLocaleString('vi-VN')} đ`}
                                  </span>
                                )}
                              </div>
                              {stop.selection_reason && (
                                <p className="text-[11px] text-neutral-600 line-clamp-1">
                                  {stop.selection_reason}
                                </p>
                              )}
                              {stop.kg_explanation && (
                                <p className="text-[11px] text-emerald-900 bg-emerald-50/80 px-2 py-0.5 rounded border border-emerald-200/50 line-clamp-1">
                                  💡 {stop.kg_explanation}
                                </p>
                              )}
                            </div>
                          </div>

                          {stop.poi_id && (
                            <button
                              type="button"
                              onClick={() => onTogglePoi(stop.poi_id!)}
                              className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center border transition cursor-pointer ${
                                isSaved
                                  ? 'bg-emerald-700 text-white border-emerald-700'
                                  : 'bg-white text-neutral-700 border-neutral-300 hover:border-emerald-600'
                              }`}
                              title={isSaved ? 'Đã thêm' : 'Thêm điểm này'}
                            >
                              {isSaved ? <Check size={14} /> : <Plus size={14} />}
                            </button>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <p className="text-xs text-neutral-500 py-2">
                      Chưa có điểm dừng nào được xếp cho ngày này.
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="pt-2 flex flex-wrap items-center justify-end gap-2 border-t border-emerald-100">
        {onSaveStopsToTrip && allStopIds.length > 0 && (
          <button
            type="button"
            onClick={() => {
              onSelectAllStops(allStopIds);
              onSaveStopsToTrip(allStopIds, `Lịch trình AI (${allStopIds.length} điểm)`);
            }}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-900 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <Plus size={14} />
            <span>Thêm vào chuyến đi có sẵn</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => onCreateTrip(allStopIds)}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs transition cursor-pointer active:scale-95"
        >
          <Luggage size={14} />
          <span>
            {allStopIds.length > 0
              ? `Lưu ${allStopIds.length} điểm & Tạo chuyến đi`
              : 'Tạo chuyến đi từ lịch trình này'}
          </span>
        </button>
      </div>
    </div>
  );
}

export default function IdeationChatView({
  allPois,
  currentUserName,
  initialPrompt,
  onConsumedInitialPrompt,
  onCreateTripFromIdea,
  onSaveIdeasToTrip,
}: IdeationChatViewProps) {
  const [messages, setMessages] = useState<IdeationMessage[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.messages)) return parsed.messages;
      }
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  const [selectedIdeaPoiIds, setSelectedIdeaPoiIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.selectedIdeaPoiIds)) return parsed.selectedIdeaPoiIds;
      }
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  const [currentItineraryState, setCurrentItineraryState] = useState<ItineraryPreviewDay[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingStatus, setStreamingStatus] = useState<string | null>(null);
  const [streamingSources, setStreamingSources] = useState<RagSourceItem[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [tripMemory, setTripMemory] = useState<Record<string, string>>(getInitialOnboardingMemory);
  const [activeConstraints, setActiveConstraints] = useState<string[]>(getInitialOnboardingConstraints);

  useEffect(() => {
    const syncOnboarding = () => {
      const mem = getInitialOnboardingMemory();
      const cons = getInitialOnboardingConstraints();
      setTripMemory((prev) => ({ ...prev, ...mem }));
      if (cons.length > 0) {
        setActiveConstraints((prev) => Array.from(new Set([...prev, ...cons])));
      }
    };
    window.addEventListener(ONBOARDING_UPDATED_EVENT, syncOnboarding);
    return () => window.removeEventListener(ONBOARDING_UPDATED_EVENT, syncOnboarding);
  }, []);
  const [isMapOpen, setIsMapOpen] = useState(false);
  const [isSplitMapCollapsed, setIsSplitMapCollapsed] = useState(false);
  const [isAttachMenuOpen, setIsAttachMenuOpen] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<ReadyAttachment | null>(null);
  const [selectedMapPoiId, setSelectedMapPoiId] = useState<string | null>(null);
  const [hoveredPoiId, setHoveredPoiId] = useState<string | null>(null);
  const [openEcoTipPoiId, setOpenEcoTipPoiId] = useState<string | null>(null);
  const [explanationPoi, setExplanationPoi] = useState<{
    id: string;
    name: string;
    snippet?: string;
  } | null>(null);

  const requestScope = useRef(createCopilotRequestScope());
  useEffect(() => {
    const scope = requestScope.current;
    return () => scope.cancel();
  }, []);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ messages, selectedIdeaPoiIds }));
    } catch (e) {
      console.error(e);
    }
  }, [messages, selectedIdeaPoiIds]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim() && !isSending) {
      const promptToRun = initialPrompt.trim();
      onConsumedInitialPrompt?.();
      void handleSend(promptToRun);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  const combinedUserText = useMemo(
    () => messages.filter((m) => m.sender === 'user').map((m) => m.text).join('. '),
    [messages]
  );

  const liveIntent = useMemo(() => {
    if (!combinedUserText.trim()) return null;
    return extractTripIntentFromPrompt(combinedUserText);
  }, [combinedUserText]);

  const mapPois = useMemo(() => {
    const byId = new Map<string, Poi>();
    messages.forEach((msg) => {
      msg.suggestedPois?.forEach((s) => {
        const poi = mapSuggestedToPoi(s, allPois);
        if (poi && !byId.has(poi.id)) {
          byId.set(poi.id, poi);
        }
      });
    });
    return Array.from(byId.values());
  }, [messages, allPois]);

  const defaultCentralMapPois = useMemo(() => {
    const valid = allPois.filter(
      (p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.lat !== 0 && p.lng !== 0
    );
    const ranked = [...valid].sort((a, b) => (b.ecoScore || 0) - (a.ecoScore || 0) || (b.rating || 0) - (a.rating || 0));
    const daNang = ranked.filter((p) => p.city === 'Đà Nẵng').slice(0, 12);
    const hue = ranked.filter((p) => p.city === 'Huế').slice(0, 12);
    return [...daNang, ...hue].slice(0, 24);
  }, [allPois]);

  const displayedMapPois = mapPois.length > 0 ? mapPois : defaultCentralMapPois;

  const entityLookup = useMemo(
    () => mapPois.map((p) => ({ id: p.id, name: p.name, city: p.city })),
    [mapPois]
  );

  const suggestedPlacesHistory = useMemo(() => {
    const seen = new Set<string>();
    messages.forEach((msg) => {
      if (msg.sender === 'assistant') {
        msg.suggestedPois?.forEach((p) => {
          if (p.name?.trim()) seen.add(p.name.trim());
        });
      }
    });
    return Array.from(seen).slice(-30);
  }, [messages]);

  const selectedIdeaIdSet = useMemo(() => new Set(selectedIdeaPoiIds), [selectedIdeaPoiIds]);

  const handleToggleIdeaPoi = (poiId: string) => {
    setSelectedIdeaPoiIds((prev) =>
      prev.includes(poiId) ? prev.filter((id) => id !== poiId) : [...prev, poiId]
    );
  };

  const handleResetChat = () => {
    setMessages([]);
    setSelectedIdeaPoiIds([]);
    setInput('');
    setPendingAttachment(null);
    setErrorMessage(null);
    setLastFailedPrompt(null);
    setTripMemory(getInitialOnboardingMemory());
    setActiveConstraints(getInitialOnboardingConstraints());
    setOpenEcoTipPoiId(null);
    setIsSplitMapCollapsed(false);
  };

  const handleFocusPoiOnMap = (poiId: string) => {
    setSelectedMapPoiId(poiId);
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      setIsSplitMapCollapsed(false);
    } else {
      setIsMapOpen(true);
    }
  };

  const handleSend = async (rawText?: string, readyAttachment?: ReadyAttachment) => {
    const activeAttachment = readyAttachment ?? pendingAttachment ?? undefined;
    const typedText = (rawText ?? input).trim();
    const text = typedText || (activeAttachment ? getDefaultAttachmentPrompt(activeAttachment) : '');
    if ((!text && !activeAttachment) || isSending) return;

    const activeRequest = requestScope.current.start();
    const isCurrent = activeRequest.isCurrent;
    const userMsgId = `idea-u-${Date.now()}`;
    const userMsg: IdeationMessage = {
      id: userMsgId,
      sender: 'user',
      text,
      timestamp: nowHHMM(),
      attachment: activeAttachment ? toAttachmentSummary(activeAttachment) : undefined,
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    if (!rawText) setInput('');
    setPendingAttachment(null);
    setErrorMessage(null);
    setLastFailedPrompt(null);
    setStreamingText('');
    setStreamingStatus(null);
    setIsSending(true);

    const parsed = extractTripIntentFromPrompt(`${combinedUserText} ${text}`.trim());

    try {
      const res = await streamCopilotChat(
        {
          message: text,
          attachment: activeAttachment?.payload,
          trip_context: {
            mode: 'ideation',
            destination: parsed.destination || 'Đà Nẵng & Huế',
            days_count: parsed.days || 4,
            current_day: 1,
            num_people: parsed.totalGuests && parsed.hasExplicitGuests ? parsed.totalGuests : 1,
            companions: parsed.hasExplicitGuests ? parsed.whoDisplay : undefined,
            budget_tier: parsed.budgetTier && parsed.hasExplicitBudget ? parsed.budgetTier : undefined,
            total_budget: parsed.hasExplicitBudget ? (parsed.budgetAmountVnd ?? undefined) : undefined,
            saved_ideas: selectedIdeaPoiIds,
            suggested_places: suggestedPlacesHistory,
            active_constraints: activeConstraints,
            trip_memory: tripMemory,
            conversation_history: nextMessages.slice(-8).map((m) => ({
              role: m.sender,
              content: m.text,
            })),
            current_itinerary_state: currentItineraryState as unknown as Array<Record<string, unknown>>,
          },
        },
        {
          signal: activeRequest.signal,
          onStatus: (statusMsg) => { if (isCurrent()) setStreamingStatus(statusMsg); },
          onDelta: (chunk) => { if (isCurrent()) setStreamingText((prev) => prev + chunk); },
          onSources: (incomingSources) => { if (isCurrent()) setStreamingSources(incomingSources); },
        }
      );

      if (!isCurrent()) return;
      if (res.detected_constraints) {
        setActiveConstraints(res.detected_constraints);
      }
      if (res.trip_memory) {
        setTripMemory((prev) => ({ ...prev, ...res.trip_memory }));
      }
      if (res.updated_itinerary_state && Array.isArray(res.updated_itinerary_state)) {
        setCurrentItineraryState(res.updated_itinerary_state as unknown as ItineraryPreviewDay[]);
      }
      const rawResolvedTitle = res.trip_memory?.attached_source_title?.trim();
      const titleMatchesCurrentAttachment =
        Boolean(rawResolvedTitle) &&
        Boolean(activeAttachment) &&
        (activeAttachment?.payload.type !== 'link' ||
          res.trip_memory?.attached_source_url === activeAttachment?.payload.url);

      const aiMsg: IdeationMessage = {
        id: `idea-a-${Date.now()}`,
        sender: 'assistant',
        text: sanitizeCopilotReplyText(res.reply_text, text),
        timestamp: nowHHMM(),
        suggestedPois: res.suggested_pois || [],
        extractedPlaces: res.extracted_places || [],
        receiptBooking: res.receipt_booking ?? null,
        nextSuggestedPrompts: res.next_suggested_prompts || [],
        avoidNotice: res.avoid_notice,
        greenImpactSummary: res.green_impact_summary,
        budgetImpactSummary: res.budget_impact_summary,
        sources: res.sources && res.sources.length > 0 ? res.sources : streamingSources,
        toolsUsed: res.tools_used,
        updatedItineraryState: (res.updated_itinerary_state as unknown as ItineraryPreviewDay[]) || undefined,
        mutationSummary: res.mutation_summary || undefined,
      };
      setMessages((prev) => {
        const enriched =
          titleMatchesCurrentAttachment && rawResolvedTitle
            ? prev.map((m) =>
                m.id === userMsgId && m.attachment
                  ? { ...m, attachment: { ...m.attachment, displayTitle: rawResolvedTitle } }
                  : m
              )
            : prev;
        return [...enriched, aiMsg];
      });
      if ((res.suggested_pois?.length || 0) > 0) {
        setIsSplitMapCollapsed(false);
      }
    } catch (err) {
      if (!isCurrent()) return;
      setErrorMessage(err instanceof Error ? err.message : 'Không thể kết nối tới trợ lý AI. Lịch trình hiện tại được giữ nguyên.');
      setLastFailedPrompt(text);
    } finally {
      if (isCurrent()) {
        activeRequest.finish();
        setStreamingText('');
        setStreamingStatus(null);
        setStreamingSources([]);
        setIsSending(false);
      }
    }
  };

  const handleCreateTripClick = (extraStopIds: string[] = []) => {
    const mergedSelectedIds = Array.from(new Set([...selectedIdeaPoiIds, ...extraStopIds]));
    if (extraStopIds.length > 0) {
      setSelectedIdeaPoiIds(mergedSelectedIds);
    }
    const mergedSet = new Set(mergedSelectedIds);
    const userSummary = combinedUserText.trim();
    const hasExplicitDays = /\d+\s*(?:ngày|đêm|n\d+đ)/i.test(userSummary);
    const aiRecommendedDays = !hasExplicitDays
      ? messages
          .filter((m) => m.sender === 'assistant')
          .map((m) => m.text.match(/(\d+)\s*(?:đến\s*(\d+)\s*)?ngày/i))
          .find(Boolean)
      : null;

    const selectedNames = mapPois
      .filter((p) => mergedSet.has(p.id))
      .map((p) => p.name);

    const promptParts: string[] = [];
    if (userSummary) {
      promptParts.push(userSummary);
    }
    if (userSummary && !hasExplicitDays && aiRecommendedDays) {
      const daysVal = aiRecommendedDays[2] || aiRecommendedDays[1];
      promptParts.push(`${daysVal} ngày`);
    }
    if (selectedNames.length > 0) {
      promptParts.push(`Ưu tiên ghé: ${selectedNames.join(', ')}`);
    }

    const historyForTrip: CopilotTripMessage[] = messages.map((m) => ({
      id: m.id,
      sender: m.sender,
      text: m.text,
      timestamp: m.timestamp,
      suggestedPois: m.suggestedPois,
      avoidNotice: m.avoidNotice,
      greenImpactSummary: m.greenImpactSummary,
      budgetImpactSummary: m.budgetImpactSummary,
      nextSuggestedPrompts: m.nextSuggestedPrompts,
    }));

    const activeItineraryState = currentItineraryState.length > 0
      ? currentItineraryState
      : ([...messages].reverse().find((m) => Array.isArray(m.updatedItineraryState) && m.updatedItineraryState.length > 0)?.updatedItineraryState ?? []);

    const mappedOutline: CopilotDayOutline[] | undefined =
      activeItineraryState.length > 0
        ? activeItineraryState.map((d, dIdx) => ({
            day: d.day_number || d.day || dIdx + 1,
            theme: d.theme || `Khám phá ${d.focus_city || 'Đà Nẵng & Huế'}`,
            focus_city: d.focus_city || liveIntent?.destination || 'Đà Nẵng',
            stops: (d.stops || []).map((s, sIdx) => ({
              id: s.poi_id || `preview-d${dIdx + 1}-s${sIdx + 1}`,
              poiId: s.poi_id,
              timeSlot: s.time_slot || '09:00',
              name: s.name || `Điểm dừng ${sIdx + 1}`,
              category: s.category || 'tham-quan',
              distanceKm: s.travel_distance_from_prev_km,
              note: s.selection_reason || s.kg_explanation,
              estimatedCost:
                s.cost_vnd !== undefined
                  ? s.cost_vnd === 0
                    ? 'Miễn phí'
                    : `~${s.cost_vnd.toLocaleString('vi-VN')} đ`
                  : undefined,
              greenScore: s.green_score,
            })),
          }))
        : undefined;

    onCreateTripFromIdea({
      initialPrompt: promptParts.join('. ').slice(0, 1800),
      selectedPoiIds: mergedSelectedIds,
      chatHistory: historyForTrip,
      itineraryOutline: mappedOutline,
    });
  };

  const chatTitle = deriveChatTitle(messages);

  return (
    <main className="flex-1 h-full bg-[#F5F5F7] flex flex-col min-w-0 relative overflow-hidden">
      {/* Top Bar đồng bộ chiều cao & phong cách với TripHeader bên Planner */}
      <header className="shrink-0 h-14 border-b border-black/[0.055] bg-white/90 backdrop-blur-xl px-4 sm:px-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full bg-emerald-50 border border-emerald-200/80 flex items-center justify-center shrink-0 overflow-hidden">
            <GreenBotAvatar size={28} state={isSending ? 'working' : 'default'} />
          </div>
          <div className="min-w-0">
            <h1 className="text-[14px] font-bold text-[#1D1D1F] truncate leading-tight">{chatTitle}</h1>
            <p className="text-[11.5px] text-[#6E6E73] truncate leading-tight">
              {[
                liveIntent?.hasExplicitDestination ? liveIntent.routeDisplay : 'Đà Nẵng & Huế',
                liveIntent?.hasExplicitWhen ? liveIntent.whenDisplay : null,
                liveIntent?.hasExplicitGuests ? liveIntent.whoDisplay : null,
                selectedIdeaPoiIds.length > 0 ? `${selectedIdeaPoiIds.length} điểm đã chọn` : null,
              ].filter(Boolean).join(' · ')}
            </p>
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleResetChat}
              title="Bắt đầu đoạn chat mới"
              className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-full bg-[#F5F5F7] hover:bg-neutral-200/80 px-3 text-xs font-semibold text-[#1D1D1F] transition cursor-pointer shrink-0"
            >
              <RotateCcw size={12} aria-hidden="true" />
              <span className="hidden sm:inline">Chat mới</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
                setIsSplitMapCollapsed((prev) => !prev);
              } else {
                setIsMapOpen(true);
              }
            }}
            aria-pressed={!isSplitMapCollapsed}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#F5F5F7] hover:bg-neutral-200/80 px-3 text-xs font-semibold text-[#1D1D1F] transition cursor-pointer"
          >
            <MapIcon size={14} className="text-[#047857]" aria-hidden="true" />
            <span className="hidden sm:inline">
              {isSplitMapCollapsed
                ? 'Hiện bản đồ'
                : 'Ẩn bản đồ'}
            </span>
          </button>

          {onSaveIdeasToTrip && selectedIdeaPoiIds.length > 0 && (
            <AppPillButton
              variant="tinted"
              size="md"
              onClick={() => onSaveIdeasToTrip(selectedIdeaPoiIds, `${selectedIdeaPoiIds.length} điểm từ AI Chat`)}
              icon={<Plus size={13} aria-hidden="true" />}
              className="h-9"
            >
              <span>Thêm {selectedIdeaPoiIds.length} điểm</span>
            </AppPillButton>
          )}

          <AppPillButton
            variant="primary"
            size="md"
            onClick={() => handleCreateTripClick()}
            icon={<Luggage size={14} aria-hidden="true" />}
            className="h-9 px-3.5 sm:px-4 text-xs"
          >
            <span>Tạo lịch trình</span>
          </AppPillButton>
        </div>
      </header>

      {/* Split-Screen Body: Left Chat Stream + Input | Right Live Synced Map (Desktop lg+) */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
      {/* Main Scrollable Chat Stream */}
      <div className="flex-1 overflow-y-auto auto-hide-scrollbar px-4 sm:px-6 py-5">
        <div className="max-w-[780px] mx-auto space-y-6 pb-8">
          {messages.length === 0 ? (
            <section className="py-10 sm:py-16 flex flex-col items-center text-center">
              <div className="mb-4 flex items-center justify-center">
                <GreenBotAvatar size={56} state="default" />
              </div>
              <h2 className="text-2xl sm:text-[32px] font-bold text-neutral-950 tracking-tight mb-2.5">
                {currentUserName?.trim()
                  ? `Hôm nay bạn muốn đi đâu, ${currentUserName.trim()}?`
                  : 'Hôm nay bạn muốn đi đâu?'}
              </h2>
              <p className="text-sm sm:text-[15px] text-neutral-600 max-w-lg leading-relaxed mb-8">
                Lên ý tưởng lịch trình xanh tại Đà Nẵng – Huế, hoặc bấm <strong className="text-neutral-900">+</strong> để đính kèm ảnh và link.
              </p>

              <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => handleSend(prompt)}
                    className="min-h-[56px] p-4 rounded-2xl bg-white border border-neutral-200 hover:border-emerald-700 hover:bg-emerald-50/30 transition shadow-2xs flex items-start gap-3 text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-700" aria-hidden="true" />
                    <span className="text-[13px] font-medium text-neutral-800 leading-snug">
                      {prompt}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ) : (
            messages.map((msg, msgIdx) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
              >
                {msg.sender === 'user' ? (
                  <div className="max-w-[85%] sm:max-w-[75%] space-y-2 flex flex-col items-end">
                    {msg.attachment && (
                      <div className="rounded-2xl border border-neutral-200 bg-white p-2.5 shadow-2xs flex items-center gap-3 max-w-full">
                        <AttachmentThumbnail
                          previewUrl={msg.attachment.previewUrl}
                          alt={msg.attachment.displayTitle}
                          type={msg.attachment.type}
                        />
                        <div className="min-w-0 text-left">
                          <p className="text-xs font-bold text-neutral-950 truncate max-w-[260px]">
                            {msg.attachment.displayTitle}
                          </p>
                          <p className="text-xs text-neutral-600 truncate">
                            {msg.attachment.subtitle}
                          </p>
                        </div>
                      </div>
                    )}
                    <div className="rounded-2xl rounded-br-sm bg-neutral-900 text-white px-4 py-3 text-[14px] leading-relaxed shadow-xs">
                      {msg.text}
                    </div>
                  </div>
                ) : (
                  <div className="w-full space-y-3">
                    <div className="bg-white rounded-[22px] p-4 sm:p-5 ring-1 ring-black/[0.045] shadow-[0_1px_2px_rgba(0,0,0,0.03),0_10px_30px_rgba(0,0,0,0.045)] space-y-3">
                      <FormattedCopilotMessage
                        text={msg.text}
                        entityLookup={entityLookup}
                        preferredCity={liveIntent?.destination}
                        onHoverPoi={setHoveredPoiId}
                        onSelectPoi={handleFocusPoiOnMap}
                        hasVisualCards={Boolean(msg.suggestedPois?.length)}
                      />

                      {msg.receiptBooking && (
                        <div
                          data-testid="receipt-booking-card"
                          className="mt-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-emerald-800 text-white flex items-center justify-center shrink-0">
                              <ReceiptText size={17} />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-emerald-950">
                                {msg.receiptBooking.is_duplicate
                                  ? 'Hóa đơn đã tồn tại trong hành trình (không thêm trùng)'
                                  : 'Đã nhận xác nhận đặt chỗ'}
                              </p>
                              <p className="text-[13px] font-semibold text-neutral-950 truncate">
                                {msg.receiptBooking.title}
                              </p>
                              <p className="text-xs text-neutral-700">
                                {msg.receiptBooking.city}
                                {msg.receiptBooking.time_str ? ` · ${msg.receiptBooking.time_str}` : ''}
                                {msg.receiptBooking.date_str ? ` · ${msg.receiptBooking.date_str}` : ''}
                                {msg.receiptBooking.checkout_str ? ` → ${msg.receiptBooking.checkout_str}` : ''}
                              </p>
                            </div>
                          </div>
                          {!msg.receiptBooking.is_duplicate && (
                            <AppPillButton
                              variant="primary"
                              size="md"
                              onClick={() => handleCreateTripClick()}
                              className="min-h-[40px]"
                            >
                              Tạo chuyến đi từ xác nhận này
                            </AppPillButton>
                          )}
                        </div>
                      )}

                      {(() => {
                        const cleanImpact = (val: string) =>
                          humanizeCopilotLine(val)
                            .replace(/^(?:🚨|⚠️|🌿|💸|📍)+\s*/u, '')
                            .replace(/\bmotorcycle\b/gi, 'xe máy')
                            .replace(/\bCO2e\b/g, 'CO₂e');
                        const visibleGreenSummary = msg.greenImpactSummary && !/Chênh lệch phát thải:\s*\+?0(?:\.00)?\s*kg CO2e/i.test(msg.greenImpactSummary)
                          ? cleanImpact(msg.greenImpactSummary)
                          : null;
                        const visibleBudgetSummary = msg.budgetImpactSummary && !/Chênh lệch chi phí:\s*\+?0\s*₫/i.test(msg.budgetImpactSummary)
                          ? cleanImpact(msg.budgetImpactSummary)
                          : null;
                        const visibleAvoid = msg.avoidNotice ? cleanImpact(msg.avoidNotice) : null;
                        if (!visibleAvoid && !visibleGreenSummary && !visibleBudgetSummary) return null;
                        return (
                          <div className="pt-1.5 flex flex-wrap gap-2 text-xs">
                            {visibleGreenSummary && (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-900 font-medium ring-1 ring-emerald-200/70">
                                <Leaf size={13} className="text-[#047857] shrink-0" aria-hidden="true" />
                                <span>{visibleGreenSummary}</span>
                              </span>
                            )}
                            {visibleBudgetSummary && (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-950 font-medium ring-1 ring-amber-200/70">
                                <Wallet size={13} className="text-amber-700 shrink-0" aria-hidden="true" />
                                <span>{visibleBudgetSummary}</span>
                              </span>
                            )}
                            {visibleAvoid && (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 text-rose-900 font-medium ring-1 ring-rose-200/70">
                                <AlertTriangle size={13} className="text-rose-700 shrink-0" aria-hidden="true" />
                                <span>{visibleAvoid}</span>
                              </span>
                            )}
                          </div>
                        );
                      })()}

                      {msg.sources && msg.sources.length > 0 && (
                        <RagSourceList sources={msg.sources} />
                      )}
                    </div>

                    {/* Itinerary Preview Card when itinerary was generated or updated */}
                    {msg.updatedItineraryState && msg.updatedItineraryState.length > 0 && (
                      <ItineraryPreviewCard
                        days={msg.updatedItineraryState}
                        selectedPoiIds={selectedIdeaPoiIds}
                        onTogglePoi={handleToggleIdeaPoi}
                        onSelectAllStops={(stopIds) => {
                          setSelectedIdeaPoiIds((prev) => {
                            const next = new Set(prev);
                            stopIds.forEach((id) => next.add(id));
                            return Array.from(next);
                          });
                        }}
                        onCreateTrip={(stopIds) => handleCreateTripClick(stopIds)}
                        onSaveStopsToTrip={onSaveIdeasToTrip}
                      />
                    )}

                    {/* Visual POI Cards (Square + Carousel arrows) */}
                    {msg.suggestedPois && msg.suggestedPois.length > 0 && (
                      <ChatPoiCarousel>
                        {msg.suggestedPois.map((poi) => {
                          const isSaved = selectedIdeaIdSet.has(poi.id);
                          const catalogPoi = mapSuggestedToPoi(poi, allPois);
                          const ecoReason = getPoiGreenScoreExplanation(poi);
                          const isEcoOpen = openEcoTipPoiId === poi.id;
                          const matchedExtracted = msg.extractedPlaces?.find((ep) => {
                            const epNorm = ep.name.toLowerCase();
                            const poiNorm = poi.name.toLowerCase();
                            return epNorm.includes(poiNorm) || poiNorm.includes(epNorm);
                          });
                          return (
                            <article
                              key={poi.id}
                              onMouseEnter={() => setHoveredPoiId(poi.id)}
                              onMouseLeave={() => {
                                setHoveredPoiId(null);
                                setOpenEcoTipPoiId((prev) => (prev === poi.id ? null : prev));
                              }}
                              onClick={() => handleFocusPoiOnMap(poi.id)}
                              className="gt-poi-card group/card relative w-[178px] sm:w-[190px] shrink-0 snap-start rounded-[18px] bg-white ring-1 ring-black/[0.05] overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.025),0_2px_10px_rgba(0,0,0,0.025)] hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-6px_rgba(10,10,10,0.08)] transition-all duration-200 cursor-pointer flex flex-col"
                            >
                              <div className="gt-poi-media relative aspect-square w-full bg-neutral-100">
                                <PoiImage
                                  src={catalogPoi?.image || poi.image_url}
                                  alt={poi.name}
                                  poiId={poi.id}
                                  poiName={poi.name}
                                  category={normalizeCategory(poi.category)}
                                  city={normalizeCity(poi.city)}
                                  fallbackMode="neutral"
                                  className="w-full h-full object-cover"
                                />
                                <button
                                  type="button"
                                  data-testid="poi-green-score-badge"
                                  aria-label={`Điểm xanh ${poi.green_score}/100: ${ecoReason}`}
                                  aria-expanded={isEcoOpen}
                                  title="Bấm để xem giải thích 4 trụ cột Điểm xanh"
                                  onMouseEnter={() => setOpenEcoTipPoiId(poi.id)}
                                  onFocus={() => setOpenEcoTipPoiId(poi.id)}
                                  onBlur={() =>
                                    setOpenEcoTipPoiId((prev) => (prev === poi.id ? null : prev))
                                  }
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenEcoTipPoiId((prev) => (prev === poi.id ? null : poi.id));
                                    setExplanationPoi({
                                      id: poi.id,
                                      name: poi.name,
                                      snippet: poi.kg_explanation || poi.swap_reason || undefined,
                                    });
                                  }}
                                  className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-emerald-950/90 hover:bg-emerald-900 text-emerald-100 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer z-10"
                                >
                                  <Leaf size={10} />
                                  <span>{poi.green_score}/100</span>
                                </button>
                                {matchedExtracted?.timestamp && (
                                  <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-black/75 text-white text-xs font-medium">
                                    {matchedExtracted.timestamp}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  aria-label={isSaved ? `Bỏ chọn ${poi.name}` : `Chọn ${poi.name} vào ý tưởng`}
                                  aria-pressed={isSaved}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleIdeaPoi(poi.id);
                                  }}
                                  className={`absolute top-2 right-2 w-8 h-8 rounded-full flex items-center justify-center shadow-sm transition cursor-pointer z-10 ${
                                    isSaved
                                      ? 'bg-[#047857] text-white'
                                      : 'bg-white/95 text-[#1D1D1F] hover:bg-white'
                                  }`}
                                  title={isSaved ? 'Đã thêm vào ý tưởng' : 'Thêm vào ý tưởng'}
                                >
                                  {isSaved ? <Check size={14} /> : <Plus size={14} />}
                                </button>
                              </div>

                              {isEcoOpen && (
                                <div
                                  role="tooltip"
                                  data-testid="poi-green-score-tooltip"
                                  onClick={(e) => e.stopPropagation()}
                                  className="absolute top-9 left-2 right-2 z-20 rounded-xl bg-neutral-950/95 text-white px-2.5 py-2 text-xs leading-snug shadow-lg border border-emerald-500/30"
                                >
                                  <p className="font-semibold text-emerald-300 mb-0.5">
                                    Điểm xanh {poi.green_score}/100
                                  </p>
                                  <p className="text-neutral-100">{ecoReason}</p>
                                </div>
                              )}

                              <div className="p-2.5 flex-1 flex flex-col justify-between gap-1">
                                <div>
                                  <h3 className="text-[13px] font-semibold leading-snug text-[#1D1D1F] line-clamp-2 min-h-[35px]" title={poi.name}>
                                    {poi.name}
                                  </h3>
                                  <p className="text-xs text-[#6E6E73] line-clamp-1">
                                    {poi.city || poi.address}
                                  </p>
                                </div>
                                <div className="grid gap-0.5 pt-1 text-xs text-[#6E6E73]">
                                  <span className="inline-flex items-center gap-0.5 font-semibold text-[#1D1D1F]">
                                    <Star size={11} className="text-amber-500 fill-amber-500" />
                                    {(poi.rating || 4.7).toFixed(1)}
                                  </span>
                                  <span className="text-[#047857] font-medium tabular-nums">
                                    {poi.price_range_display || poi.category}
                                  </span>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </ChatPoiCarousel>
                    )}

                    {/* Follow-up prompt chips ở tin nhắn AI gần nhất (không lặp câu hỏi dẫn) */}
                    {(() => {
                      if (msgIdx !== messages.length - 1) return null;
                      const chips = sanitizeQuickReplyChips(msg.nextSuggestedPrompts, msg.text);
                      if (chips.length === 0) return null;
                      return (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {chips.map((chip) => (
                            <AppPillButton
                              key={chip}
                              variant="secondary"
                              size="md"
                              onClick={() => handleSend(chip)}
                              className="min-h-[38px] font-medium"
                            >
                              {chip}
                            </AppPillButton>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            ))
          )}

          {isSending && (
            <div className="w-full bg-white border border-emerald-200/90 rounded-2xl p-4 sm:p-5 shadow-2xs">
              <AiStreamingShell
                isStreaming={isSending}
                hasContent={Boolean(streamingText)}
                statusText={streamingStatus || 'Đang tìm gợi ý phù hợp tại Đà Nẵng & Huế…'}
              >
                {streamingText ? (
                  <>
                    <FormattedCopilotMessage
                      text={streamingText}
                      entityLookup={entityLookup}
                      preferredCity={liveIntent?.destination}
                      onHoverPoi={setHoveredPoiId}
                      onSelectPoi={(poiId) => {
                        setSelectedMapPoiId(poiId);
                        setIsMapOpen(true);
                      }}
                    />
                    {streamingSources.length > 0 && (
                      <RagSourceList sources={streamingSources} />
                    )}
                  </>
                ) : null}
              </AiStreamingShell>
            </div>
          )}

          {errorMessage && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-900">
              <span>{errorMessage}</span>
              {lastFailedPrompt && (
                <AppPillButton
                  variant="primary"
                  size="sm"
                  onClick={() => handleSend(lastFailedPrompt)}
                  className="bg-rose-700 border-rose-700 hover:bg-rose-800"
                >
                  Thử lại
                </AppPillButton>
              )}
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Bottom Floating Input Bar (+ Multimodal Attach Menu + Staged Preview) */}
      <footer className="shrink-0 px-4 sm:px-8 pb-[84px] md:pb-4 pt-2 bg-transparent">
        <div className="max-w-[744px] mx-auto relative">
          <ChatAttachmentMenu
            isOpen={isAttachMenuOpen}
            onClose={() => setIsAttachMenuOpen(false)}
            onSelectAttachment={(ready) => {
              setPendingAttachment(ready);
              setTimeout(() => textareaRef.current?.focus(), 0);
            }}
          />

          <AiPromptComposer
            textareaRef={textareaRef}
            value={input}
            onChange={setInput}
            onSubmit={() => void handleSend()}
            isGenerating={isSending}
            canSend={Boolean(input.trim() || pendingAttachment)}
            placeholder={getAttachmentPlaceholder(
              pendingAttachment,
              'Hỏi GreenTrip AI...'
            )}
            ariaLabel="Nhập câu hỏi khởi tạo ý tưởng chuyến đi"
            topSlot={
              pendingAttachment ? (
                <StagedAttachmentChip
                  attachment={pendingAttachment}
                  onRemove={() => setPendingAttachment(null)}
                />
              ) : null
            }
            onPaste={(e) => {
              const file = e.clipboardData?.files?.[0];
              if (!file) return;
              e.preventDefault();
              void fileToReadyAttachment(file, 'file')
                .then((ready) => setPendingAttachment(ready))
                .catch((err) => setErrorMessage(err instanceof Error ? err.message : 'Không thể đọc ảnh đã dán.'));
            }}
            onDropFile={(file) => {
              void fileToReadyAttachment(file, 'file')
                .then((ready) => {
                  setPendingAttachment(ready);
                  setTimeout(() => textareaRef.current?.focus(), 0);
                })
                .catch((err) => setErrorMessage(err instanceof Error ? err.message : 'Không thể đọc tệp đính kèm.'));
            }}
            leftActions={
              <button
                type="button"
                onClick={() => setIsAttachMenuOpen((prev) => !prev)}
                aria-label="Đính kèm ảnh, tệp hoặc đường dẫn"
                aria-expanded={isAttachMenuOpen}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                  isAttachMenuOpen
                    ? 'bg-neutral-900 text-white rotate-45'
                    : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-900'
                }`}
                title="Đính kèm ảnh, tệp hoặc đường dẫn"
              >
                <Plus size={18} strokeWidth={2.2} />
              </button>
            }
          />

          <p className="mt-2 text-center text-xs text-neutral-600">
            GreenTrip AI có thể nhầm lẫn. Hãy kiểm tra lại thông tin quan trọng.
          </p>
        </div>
      </footer>
        </div>

        {/* Desktop Split-Screen Interactive Map (auto-open Central Vietnam map on xl+ empty state) */}
        {displayedMapPois.length > 0 && !isSplitMapCollapsed && (
          <aside
            aria-label="Bản đồ địa điểm tương tác"
            className={`${
              mapPois.length > 0 ? 'hidden lg:flex w-[44%] xl:w-[46%]' : 'hidden xl:flex w-[44%] 2xl:w-[46%]'
            } gt-floating-map-shell shrink-0 h-full`}
          >
            <div className="gt-floating-map-surface w-full h-full overflow-hidden relative">
              <button
                type="button"
                onClick={() => setIsSplitMapCollapsed(true)}
                aria-label="Thu gọn bản đồ"
                title="Thu gọn bản đồ"
                className="absolute top-3 left-3 z-[400] w-10 h-10 rounded-full bg-white/95 hover:bg-white border border-neutral-200 shadow-md flex items-center justify-center text-neutral-900 cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              >
                <ArrowLeft size={17} />
              </button>
              {mapPois.length === 0 && (
                <div className="absolute top-3 right-3 z-[400] rounded-full bg-white/95 backdrop-blur-sm border border-neutral-200 px-3 py-1.5 text-xs font-semibold text-neutral-900 shadow-sm pointer-events-none">
                  Đà Nẵng – Huế · Điểm xanh nổi bật
                </div>
              )}
              <PoiMap
                pois={displayedMapPois}
                selectedPoiId={selectedMapPoiId}
                hoveredPoiId={hoveredPoiId}
                onSelectPoi={setSelectedMapPoiId}
                onHoverPoi={setHoveredPoiId}
                hideTopControls
              />
            </div>
          </aside>
        )}
      </div>

      {/* Quick Map Preview Modal chuẩn MindTrip [🗺️ Map] */}
      {isMapOpen && displayedMapPois.length > 0 && (
        <AppModalShell
          title={
            mapPois.length > 0
              ? `Bản đồ các điểm đang thảo luận (${mapPois.length})`
              : `Bản đồ Miền Trung (${displayedMapPois.length} điểm xanh nổi bật)`
          }
          titleId="ideation-map-modal-title"
          closeLabel="Đóng bản đồ"
          onClose={() => setIsMapOpen(false)}
          maxWidthClass="max-w-4xl"
          zIndexClass="z-[90]"
          bodyClassName="p-0 sm:p-0 h-[68vh] relative"
        >
              <PoiMap
                pois={displayedMapPois}
                selectedPoiId={selectedMapPoiId}
                hoveredPoiId={hoveredPoiId}
                onSelectPoi={setSelectedMapPoiId}
                onHoverPoi={setHoveredPoiId}
                hideTopControls
              />
        </AppModalShell>
      )}
      {explanationPoi && (
        <ExplanationModal
          poiId={explanationPoi.id}
          poiName={explanationPoi.name}
          explanationSnippet={explanationPoi.snippet}
          isOpen={Boolean(explanationPoi)}
          onClose={() => setExplanationPoi(null)}
        />
      )}
    </main>
  );
}
