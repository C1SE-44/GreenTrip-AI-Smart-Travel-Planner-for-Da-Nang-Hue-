import { Calendar, CheckCircle2, MapPin, Wallet } from 'lucide-react';
import type {
  CopilotExtractedPlace,
  CopilotReceiptBooking,
  CopilotSuggestedPoi,
  RagSourceItem,
} from '@/services/copilotService';
import { normalizeCopilotMessageSingleCta } from './chatAttachmentUtils';

export interface CopilotAttachmentSummary {
  type: 'file' | 'link' | 'receipt';
  displayTitle: string;
  subtitle: string;
  previewUrl?: string;
  url?: string;
}

export interface CopilotChatMessageItem {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp?: string;
  attachment?: CopilotAttachmentSummary;
  suggestedPois?: CopilotSuggestedPoi[];
  extractedPlaces?: CopilotExtractedPlace[];
  receiptBooking?: CopilotReceiptBooking | null;
  sources?: RagSourceItem[];
  avoidNotice?: string | null;
  greenImpact?: string | null;
  budgetImpact?: string | null;
  actionType?: string;
  factCheckWarning?: string | null;
  mutationSummary?: string[];
  updatedDaysCount?: number | null;
  updatedDestination?: string | null;
  hasMutatedItinerary?: boolean;
  reasoningTrace?: string;
}

export interface CopilotEntityLookupItem {
  id: string;
  name: string;
  city?: string;
}

function normalizeLookupText(value: string): string {
  return value
    .replace(/\(.*?\)/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function inferCityTag(value?: string): 'hue' | 'danang' | null {
  if (!value) return null;
  const norm = normalizeLookupText(value);
  const hasHue = norm.includes('hue');
  const hasDn = norm.includes('da nang') || norm.includes('danang') || norm.includes('hoi an');
  if (hasHue && !hasDn) return 'hue';
  if (hasDn && !hasHue) return 'danang';
  return null;
}

export function sanitizeCopilotReplyText(rawText: string, userPrompt = ''): string {
  const trimmed = (rawText || '').trim();
  const lower = trimmed.toLowerCase();
  const isRawTechError =
    lower === 'please wait...' ||
    lower === 'please wait' ||
    lower.includes('<title>please wait') ||
    lower.includes('just a moment...') ||
    lower.includes('enable javascript and cookies') ||
    lower.includes('<!doctype html') ||
    lower.includes('<html');

  if (!isRawTechError) return trimmed;

  const hasSocialUrl = /(?:tiktok\.com|vt\.tiktok\.com|facebook\.com|fb\.watch|instagram\.com|youtu\.be|youtube\.com)/i.test(
    userPrompt
  );
  if (hasSocialUrl) {
    return (
      'Mình chưa thể đọc trực tiếp nội dung từ liên kết mạng xã hội bạn vừa dán (do nền tảng chặn truy cập tự động).\n\n' +
      'Bạn chỉ cần gõ **tên địa điểm, tên quán hoặc mô tả ngắn trong video**, mình sẽ tra cứu ngay tọa độ thật, giá tham khảo và gợi ý khung giờ vắng khách cho bạn. Bạn đang quan tâm đến điểm nào trong video đó?'
    );
  }
  return 'Hệ thống đang tạm thời phản hồi chậm. Bạn vui lòng bấm thử lại hoặc nhập tên địa điểm bạn quan tâm nhé!';
}

export function findMatchingPoiIdForLabel(
  label: string,
  entityLookup?: CopilotEntityLookupItem[],
  preferredCity?: string
): string | null {
  if (!entityLookup || entityLookup.length === 0) return null;
  const cleaned = normalizeLookupText(label);
  if (cleaned.length < 3) return null;

  const preferredTag = inferCityTag(preferredCity);
  const labelCityTag = inferCityTag(label);
  const effectiveCityTag = labelCityTag || preferredTag;

  // Disambiguate the 3 Linh Ung Pagodas explicitly
  const isLinhUng = cleaned.includes('linh ung');
  const wantsSonTra = cleaned.includes('son tra') || cleaned.includes('bai but');
  const wantsBaNa = cleaned.includes('ba na');
  const wantsNonNuoc = cleaned.includes('non nuoc') || cleaned.includes('ngu hanh son');

  const isCompatibleCandidate = (item: CopilotEntityLookupItem, itemNorm: string): boolean => {
    if (isLinhUng) {
      if (wantsSonTra && (itemNorm.includes('ba na') || itemNorm.includes('non nuoc'))) return false;
      if (wantsBaNa && (itemNorm.includes('son tra') || itemNorm.includes('bai but') || itemNorm.includes('non nuoc'))) return false;
      if (wantsNonNuoc && (itemNorm.includes('ba na') || itemNorm.includes('son tra') || itemNorm.includes('bai but'))) return false;
    }
    if (effectiveCityTag) {
      const itemTag = inferCityTag(item.city);
      if (itemTag && itemTag !== effectiveCityTag) return false;
    }
    return true;
  };

  let bestPartialId: string | null = null;
  let bestPartialScore = 0;

  for (const item of entityLookup) {
    const itemFull = normalizeLookupText(item.name);
    if (!itemFull || !isCompatibleCandidate(item, itemFull)) continue;

    // 1. Exact normalized match always wins
    if (itemFull === cleaned) {
      return item.id;
    }

    // 1b. Explicit Linh Ung Pagoda site disambiguation (handles 'Bãi Bụt' sitting between 'Linh Ứng' and 'Sơn Trà')
    if (isLinhUng && itemFull.includes('linh ung')) {
      if (wantsSonTra && (itemFull.includes('son tra') || itemFull.includes('bai but'))) {
        return item.id;
      }
      if (wantsBaNa && itemFull.includes('ba na')) {
        return item.id;
      }
      if (wantsNonNuoc && (itemFull.includes('non nuoc') || itemFull.includes('ngu hanh son'))) {
        return item.id;
      }
    }

    // 2. Careful substring match: require strong length overlap (>= 60%) or explicit Linh Ung site match
    if (cleaned.length >= 6) {
      const contained = itemFull.includes(cleaned) || cleaned.includes(itemFull);
      if (contained) {
        const shorter = Math.min(cleaned.length, itemFull.length);
        const longer = Math.max(cleaned.length, itemFull.length);
        const ratio = shorter / longer;
        const tokenCount = cleaned.split(' ').filter(Boolean).length;
        if (ratio >= 0.6 || (isLinhUng && tokenCount >= 4)) {
          if (ratio > bestPartialScore) {
            bestPartialScore = ratio;
            bestPartialId = item.id;
          }
        }
      }
    }
  }

  return bestPartialId;
}

function renderInlineMarkdown(
  text: string,
  entityLookup?: CopilotEntityLookupItem[],
  onHoverPoi?: (id: string | null) => void,
  onSelectPoi?: (id: string) => void,
  preferredCity?: string
) {
  const parts = text.split(/(\*\*.*?\*\*|\*[^*\n]+?\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      const inner = part.slice(2, -2);
      const matchedPoiId = findMatchingPoiIdForLabel(inner, entityLookup, preferredCity);
      if (matchedPoiId && (onHoverPoi || onSelectPoi)) {
        return (
          <button
            key={i}
            type="button"
            onMouseEnter={() => onHoverPoi?.(matchedPoiId)}
            onMouseLeave={() => onHoverPoi?.(null)}
            onClick={() => onSelectPoi?.(matchedPoiId)}
            className="inline-flex items-center gap-1 px-2 py-0.5 mx-0.5 rounded-full bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-950 font-semibold transition-colors cursor-pointer align-baseline"
            title="Di chuột để sáng ghim trên bản đồ • Bấm để xem chi tiết địa điểm"
          >
            <MapPin size={11} className="text-emerald-700 shrink-0" />
            <span className="underline decoration-emerald-600/50 underline-offset-2">{inner}</span>
          </button>
        );
      }
      return (
        <strong key={i} className="font-semibold text-neutral-950">
          {inner}
        </strong>
      );
    }
    if (part.length >= 3 && part.startsWith('*') && part.endsWith('*')) {
      return (
        <em key={i} className="italic text-neutral-700">
          {part.slice(1, -1)}
        </em>
      );
    }
    return part;
  });
}

export function humanizeCopilotLine(raw: string): string {
  return raw
    .replace(/(?:\*{1,2})?Đồ thị tri thức\s*(?:\(KG\))?(?:\*{1,2})?\s*:\s*(?:\*{1,2})?\s*(?:Đồ thị tri thức\s*:\s*)?/gi, 'Gợi ý: ')
    .replace(/\bIN_CATEGORY\s*[→>-]+\s*/gi, 'Danh mục: ')
    .replace(/\bKnowledge Graph\b/gi, 'Thông tin địa điểm')
    .replace(/\(KG\)/g, '(Thông tin địa điểm)')
    .replace(/\bdriving\b/gi, 'ô tô')
    .replace(/chống zig-zag/gi, 'nhờ tuyến đường ngắn hơn')
    .replace(/\b(\d{1,3}(?:,\d{3})+)\s*(?:đ|₫)/g, (_, amount: string) => `${amount.replace(/,/g, '.')} ₫`)
    .replace(/\s*\((?:Category|Activity)\)/g, '')
    .replace(/\bnature\/culture\/food\b/gi, 'thiên nhiên, văn hóa, ẩm thực')
    .replace(/\bmotorcycle\b/gi, 'xe máy')
    .replace(/\belectric_bus\b/gi, 'xe buýt điện')
    .replace(/\bpublic_bus\b/gi, 'xe buýt')
    .replace(/\btaxi_car\b/gi, 'taxi')
    .replace(/\bprivate_car\b/gi, 'ô tô')
    .replace(/\bwalking\b/gi, 'đi bộ')
    .replace(/\bCO2e\b/g, 'CO₂e')
    .replace(/^(?:📅|🌿|⚠️|🚨|🌱|📍|💸|✅)+\s*/u, '');
}

function renderTimePillAndInline(
  text: string,
  entityLookup?: CopilotEntityLookupItem[],
  onHoverPoi?: (id: string | null) => void,
  onSelectPoi?: (id: string) => void,
  preferredCity?: string
) {
  const cleaned = humanizeCopilotLine(text);
  const timeMatch = cleaned.match(/^(\*\*)?\[?(\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2})\]?\s*(.*)$/);
  if (timeMatch) {
    const slot = timeMatch[2].replace(/\s*[-–]\s*/, '–');
    const rest = timeMatch[1] ? `**${timeMatch[3]}` : timeMatch[3];
    return (
      <>
        <span className="inline-block text-xs font-medium text-[#6E6E73] tabular-nums mr-2 align-baseline">
          {slot}
        </span>
        {renderInlineMarkdown(rest, entityLookup, onHoverPoi, onSelectPoi, preferredCity)}
      </>
    );
  }
  return renderInlineMarkdown(cleaned, entityLookup, onHoverPoi, onSelectPoi, preferredCity);
}

export function FormattedCopilotMessage({
  text,
  entityLookup,
  preferredCity,
  onHoverPoi,
  onSelectPoi,
  hasVisualCards = false,
}: {
  text: string;
  entityLookup?: CopilotEntityLookupItem[];
  preferredCity?: string;
  onHoverPoi?: (id: string | null) => void;
  onSelectPoi?: (id: string) => void;
  hasVisualCards?: boolean;
}) {
  const normalizedText = normalizeCopilotMessageSingleCta(text);
  const kgHeadingRegex = /(?:^|\n)(?:#{1,6}[ \t]+)?(?:\*\*)?(?:Gợi ý chọn lọc từ Đồ thị Tri thức GreenTrip|Danh sách[^\n]*(?:Đồ thị Tri thức|Knowledge Graph))[^\n]*\n([\s\S]*?)(?=\n(?:Bạn muốn|Hãy |Mình có thể)|$)/i;
  const kgMatch = hasVisualCards ? normalizedText.match(kgHeadingRegex) : null;
  const displayText = kgMatch
    ? normalizedText.replace(kgMatch[0], '\n').replace(/\n{3,}/g, '\n\n').trim()
    : normalizedText;
  const kgDetailsBlock = kgMatch ? kgMatch[0].trim() : null;
  const detailLine = /^\s*(?:[-*+•]\s+)?\*{0,2}(?:Lý do|Đồ thị tri thức(?:\s*\(KG\))?)\s*\*{0,2}\s*:/i;
  const allLines = displayText.split('\n');
  const detailLines = allLines.filter((line) => detailLine.test(line));
  const lines = allLines.filter((line) => !detailLine.test(line));

  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed text-neutral-800">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={idx} className="h-1" />;
        }

        // Hide internal backend/file-path debug lines from end users
        if (
          /^\*?\(Nguồn tham khảo đã kiểm chứng:/i.test(trimmed) ||
          /data\/raw\/[a-z0-9_.-]+\.(?:csv|json)/i.test(trimmed) ||
          /Đề xuất chỉnh sửa lịch trình đã bị từ chối vì chứa địa điểm không xác minh/i.test(trimmed)
        ) {
          return null;
        }

        // Markdown headings (#### Day header or ### Section header)
        const h4Match = trimmed.match(/^#{4,6}\s+(.*)$/);
        if (h4Match) {
          const heading = humanizeCopilotLine(h4Match[1]).replace(/:\s*$/, '');
          return (
            <div key={idx} className="pt-2 pb-0.5">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1D1D1F] tabular-nums">
                <Calendar size={12} className="text-[#047857] shrink-0" aria-hidden="true" />
                <span>{heading}</span>
              </span>
            </div>
          );
        }

        const h3Match = trimmed.match(/^#{1,3}\s+(.*)$/);
        if (h3Match) {
          const heading = humanizeCopilotLine(h3Match[1]).replace(/:\s*$/, '');
          return (
            <h4 key={idx} className="pt-2 pb-0.5 text-[13.5px] font-bold text-[#1D1D1F] tracking-tight">
              {heading}
            </h4>
          );
        }

        // Numbered list item
        const numMatch = trimmed.match(/^(\d+)\.\s*(.*)/);
        if (numMatch) {
          const num = numMatch[1];
          const content = numMatch[2];
          return (
            <div key={idx} className="flex items-start gap-2.5 pl-1 my-1.5">
              <span className="font-bold text-[13px] text-neutral-900 shrink-0">
                {num}.
              </span>
              <div className="flex-1 leading-normal text-neutral-800">
                {renderTimePillAndInline(content, entityLookup, onHoverPoi, onSelectPoi, preferredCity)}
              </div>
            </div>
          );
        }

        // Special Badges: Di chuyển, Chi phí
        if (
          trimmed.startsWith('📍') ||
          trimmed.startsWith('- 📍') ||
          trimmed.startsWith('* 📍') ||
          trimmed.includes('Di chuyển:')
        ) {
          return (
            <div key={idx} className="flex items-start gap-2 my-1 text-[12px] text-neutral-700 bg-[#F5F5F7]/90 px-3 py-2 rounded-xl">
              <MapPin size={13} className="mt-0.5 shrink-0 text-[#047857]" aria-hidden="true" />
              <div className="flex-1 leading-normal">
                {renderTimePillAndInline(trimmed.replace(/^[-*+]\s*/, ''), entityLookup, onHoverPoi, onSelectPoi, preferredCity)}
              </div>
            </div>
          );
        }

        if (trimmed.includes('💸') || trimmed.includes('Chi phí:')) {
          return (
            <div key={idx} className="flex items-start gap-2 my-1 text-[12px] text-amber-950 bg-amber-50/80 px-3 py-2 rounded-xl">
              <Wallet size={13} className="mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
              <div className="flex-1 leading-normal">
                {renderTimePillAndInline(trimmed.replace(/^[-*+]\s*/, ''), entityLookup, onHoverPoi, onSelectPoi, preferredCity)}
              </div>
            </div>
          );
        }

        if (trimmed.startsWith('✅') || trimmed.startsWith('- ✅') || trimmed.startsWith('* ✅')) {
          return (
            <div key={idx} className="flex items-start gap-2 my-1 text-[12px] text-emerald-950 bg-emerald-50/80 px-3 py-2 rounded-xl">
              <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-[#047857]" aria-hidden="true" />
              <div className="flex-1 leading-normal">
                {renderTimePillAndInline(trimmed.replace(/^[-*+]\s*/, ''), entityLookup, onHoverPoi, onSelectPoi, preferredCity)}
              </div>
            </div>
          );
        }

        // Bullet point lines starting with "- ", "* ", "+ " -> unified green dot
        if (/^[-*+]\s+/.test(trimmed)) {
          const content = trimmed.replace(/^[-*+]\s+/, '');
          const isSubDetail = /^\*?(?:Lý do|Đồ thị tri thức|Gợi ý nổi bật|Danh mục):/i.test(content);
          return (
            <div key={idx} className={`flex items-start gap-2 ${isSubDetail ? 'pl-4 text-[12px] text-[#6E6E73]' : 'pl-1 text-neutral-800'} my-1`}>
              <span className={`rounded-full mt-2 shrink-0 ${isSubDetail ? 'w-1 h-1 bg-emerald-500/70' : 'w-1.5 h-1.5 bg-emerald-600'}`} />
              <div className="flex-1 leading-normal">
                {renderTimePillAndInline(content, entityLookup, onHoverPoi, onSelectPoi, preferredCity)}
              </div>
            </div>
          );
        }

        // Section header (e.g. "**1. Tiêu đề**")
        if (trimmed.startsWith('**') && trimmed.endsWith('**') && !trimmed.slice(2, -2).includes('**')) {
          const headerText = humanizeCopilotLine(trimmed.slice(2, -2));
          return (
            <h4
              key={idx}
              className="font-bold text-[13.5px] text-[#1D1D1F] mt-2.5 mb-1 first:mt-0 tracking-tight"
            >
              {headerText}
            </h4>
          );
        }

        return (
          <p key={idx} className="leading-relaxed">
            {renderTimePillAndInline(trimmed, entityLookup, onHoverPoi, onSelectPoi, preferredCity)}
          </p>
        );
      })}
      {(kgDetailsBlock || detailLines.length > 0) && (
        <details className="mt-2 rounded-xl bg-[#F5F5F7]/85 px-3 py-2 text-xs text-[#6E6E73]">
          <summary className="cursor-pointer font-medium text-[#1D1D1F] select-none hover:text-emerald-800 transition-colors">
            Xem chi tiết lý do gợi ý
          </summary>
          <div className="mt-2 space-y-1 text-[12px] leading-relaxed text-[#525252]">
            {[...(kgDetailsBlock?.split('\n').slice(1) || []), ...detailLines].map((item, i) => (
              <p key={i}>{renderTimePillAndInline(item.replace(/^[-*+]\s*/, ''), entityLookup, onHoverPoi, onSelectPoi, preferredCity)}</p>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
