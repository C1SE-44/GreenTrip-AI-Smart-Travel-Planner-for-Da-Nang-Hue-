export type GuideView = 'home' | 'explore' | 'saved' | 'trips' | 'chat' | 'profile';
export type GuideScope = GuideView | 'itinerary' | 'calendar';

interface GuideTarget {
  selector: string;
  title: string;
  description: string;
  preview?: boolean;
  highlightSelector?: string;
  scrollToSelector?: string;
  beforeEnter?: (trigger: HTMLElement) => void;
  afterExit?: () => void;
}

export function findVisibleElement(selector: string): HTMLElement | undefined {
  return Array.from(document.querySelectorAll<HTMLElement>(selector)).find((node) =>
    node.getClientRects().length > 0 &&
    getComputedStyle(node).visibility === 'visible' &&
    !node.matches(':disabled, [aria-disabled="true"]'),
  );
}

function findAnyVisibleElement(selector: string): HTMLElement | undefined {
  return Array.from(document.querySelectorAll<HTMLElement>(selector)).find((node) =>
    node.getClientRects().length > 0 &&
    getComputedStyle(node).visibility === 'visible',
  );
}

function safeClickIfClosed(trigger: HTMLElement, openSelector: string): void {
  if (!findAnyVisibleElement(openSelector)) {
    trigger.click();
  }
}

function safeClickClose(closeSelector: string, closeAppModals = false): void {
  if (closeAppModals) {
    window.dispatchEvent(new Event('greentrip:guide-close-modals'));
  }
  const closeBtn = findAnyVisibleElement(closeSelector);
  if (closeBtn) {
    closeBtn.click();
  }
}

function closeAnyPlannerPopups(): void {
  window.dispatchEvent(new Event('greentrip:guide-close-modals'));
  safeClickClose('section[aria-labelledby="planner-suggestions-modal-title"] button[aria-label="Đóng"]');
  safeClickClose('section[aria-labelledby="optimization-preview-title"] button[aria-label="Đóng"]');
  safeClickClose('button[aria-label="Đóng bảng tùy chỉnh"]');
  safeClickClose('button[aria-label="Đóng thông báo"]');
  safeClickClose('section[aria-labelledby="eco-packing-title"] button[aria-label="Đóng checklist hành trang"]', true);
}

const createTrip: GuideTarget = {
  selector: '[data-guide="create-trip"]',
  title: 'Tạo chuyến đi theo ý riêng',
  description: 'Chọn Đà Nẵng, Huế hoặc cả hai, nhập ngày đi, số khách và sở thích để AI tạo khung lịch phù hợp.',
  preview: true,
};

function openCustomizeDrawerFromMenu(trigger: HTMLElement): void {
  if (findAnyVisibleElement('[data-planner-surface="customization"] section')) return;
  const direct = findAnyVisibleElement('[data-guide="customize-trip"]');
  if (direct) {
    direct.click();
    return;
  }
  trigger.click();
  window.setTimeout(() => {
    findAnyVisibleElement('[data-guide="customize-trip"]')?.click();
  }, 50);
}

const customizeStep: GuideTarget = {
  selector: '[data-guide="trip-menu"]',
  highlightSelector: '[data-planner-surface="customization"] section',
  title: 'Tùy chỉnh phương tiện & CO₂e',
  description: 'Mở Tùy chỉnh hành trình để đổi phương tiện hoặc chọn Chỉnh theo ngày.',
  beforeEnter: (trigger) => openCustomizeDrawerFromMenu(trigger),
  afterExit: () => safeClickClose('button[aria-label="Đóng bảng tùy chỉnh"]'),
};

const steps: Partial<Record<GuideScope, GuideTarget[][]>> = {
  home: [
    [{
      selector: '#trip-packages button[aria-label^="Xem hành trình"]',
      title: 'Khám phá gói mẫu Must Try',
      description: 'Các hành trình Đà Nẵng – Huế được chọn lọc sẵn theo chủ đề và lưu trú xanh. Bước tiếp theo sẽ tự mở thử một gói để bạn xem.',
    }],
    [{
      selector: '#trip-packages button[aria-label^="Xem hành trình"]',
      highlightSelector: 'section[aria-labelledby="trip-package-dialog-title"] footer',
      scrollToSelector: 'section[aria-labelledby="trip-package-dialog-title"] footer',
      title: 'Xem lịch mẫu & nút tạo ở cuối',
      description: 'Lướt xuống cuối gói để xem chi tiết điểm lưu trú và bấm "Dùng gói này" khi bạn muốn tạo chuyến đi thật (hướng dẫn dừng tại đây, không tự tạo).',
      beforeEnter: (trigger) => safeClickIfClosed(trigger, 'section[aria-labelledby="trip-package-dialog-title"]'),
      afterExit: () => safeClickClose('button[aria-label="Đóng chi tiết gói"]', true),
    }],
    [createTrip],
    [{
      selector: 'input[name="home_ai_prompt"]',
      title: 'Hỏi nhanh Trợ lý AI',
      description: 'Nhập câu hỏi về lịch trình, quán ăn bản địa hoặc thời tiết để mở thẳng khung trò chuyện với AI.',
      preview: true,
    }, {
      selector: 'input[name="home_search"]',
      title: 'Tìm kiếm nhanh',
      description: 'Tìm nhanh homestay, quán ăn hoặc điểm xanh ở Đà Nẵng và Huế.',
      preview: true,
    }],
  ],
  explore: [
    [{
      selector: '[data-guide="search-places"]',
      title: 'Tìm địa điểm muốn ghé',
      description: 'Nhập tên điểm, món ăn hoặc nhu cầu như “cà phê yên tĩnh”, “chùa Huế” để lọc nhanh.',
      preview: true,
    }],
    [{
      selector: '[data-guide="filter-places"]',
      highlightSelector: 'section[aria-labelledby="filter-modal-title"]',
      title: 'Bộ lọc Xanh & Bản địa',
      description: 'Đã mở sẵn bảng Bộ lọc: bạn có thể chỉnh Điểm xanh, Ngân sách hoặc bật Quán bản địa ít đông. Khi chuyển bước, bảng sẽ tự đóng.',
      beforeEnter: (trigger) => safeClickIfClosed(trigger, 'section[aria-labelledby="filter-modal-title"]'),
      afterExit: () => safeClickClose('button[aria-label="Đóng bộ lọc"]', true),
    }],
    [{
      selector: 'button[aria-label*="yêu thích"], button[aria-label*="Lưu "]',
      title: 'Lưu vào Bộ sưu tập',
      description: 'Bấm trái tim trên thẻ bất kỳ để lưu địa điểm ưa thích, sau này có thể tạo ngay lịch trình từ mục Đã lưu.',
    }],
  ],
  saved: [
    [createTrip],
  ],
  trips: [[createTrip]],
  itinerary: [
    [{
      selector: '[data-guide="ideas-section"]',
      title: 'Ý tưởng',
      description: 'Lưu nơi bạn muốn ghé. Kéo vào một ngày hoặc chọn Xếp vào lịch.',
      beforeEnter: () => closeAnyPlannerPopups(),
    }],
    [{
      selector: '[data-guide="open-suggestions"]',
      title: 'Nút Gợi ý địa điểm',
      description: 'Bấm vào đây để xem các gói địa điểm gợi ý theo sở thích chuyến đi. Bước tiếp theo sẽ tự mở bảng Gợi ý để bạn xem.',
    }],
    [{
      selector: '[data-guide="open-suggestions"]',
      highlightSelector: 'section[aria-labelledby="planner-suggestions-modal-title"]',
      title: 'Gợi ý địa điểm theo sở thích',
      description: 'Có các gói theo chủ đề (Ẩm thực, Tâm linh, Thiên nhiên...) và mục "Có thể bạn sẽ thích" dựa trên điểm bạn đã chọn. Bấm + để đưa vào Ý tưởng; sang bước sau bảng sẽ tự đóng.',
      beforeEnter: (trigger) => safeClickIfClosed(trigger, 'section[aria-labelledby="planner-suggestions-modal-title"]'),
      afterExit: () => safeClickClose('section[aria-labelledby="planner-suggestions-modal-title"] button[aria-label="Đóng"]', true),
    }],
    [{
      selector: '[data-guide="schedule-ideas"]',
      title: 'Xếp vào lịch',
      description: 'Khi trong Ý tưởng có điểm chưa xếp, bấm nút này để hệ thống tự đưa vào các ngày còn chỗ. Bước tiếp theo sẽ mở thử bảng xem trước.',
    }, {
      selector: '[data-guide="add-day-place"]',
      title: 'Lịch trình từng ngày của bạn',
      description: 'Các địa điểm chính thức được xếp theo thứ tự giờ trong từng ngày. Bấm "+ Thêm điểm" ở cuối ngày bất kỳ nếu bạn muốn tự thêm địa điểm.',
      preview: true,
    }],
    [{
      selector: '[data-guide="schedule-ideas"]',
      highlightSelector: 'section[aria-labelledby="optimization-preview-title"]',
      title: 'Xem trước trước khi lưu lịch',
      description: 'Chọn mức Thong thả (2), Cân bằng (3) hoặc Dày đặc (5 điểm/ngày) để xem trước thay đổi rồi bấm Lưu thay đổi. Sang bước sau bảng sẽ tự đóng.',
      beforeEnter: (trigger) => safeClickIfClosed(trigger, 'section[aria-labelledby="optimization-preview-title"]'),
      afterExit: () => safeClickClose('section[aria-labelledby="optimization-preview-title"] button[aria-label="Đóng"]', true),
    }],
    [{
      selector: '[data-planner-day-picker]',
      title: 'Đổi ngày xem lịch trình',
      description: 'Chọn "Tất cả ngày" để xem tổng quan hoặc chọn riêng Ngày 1, Ngày 2... để theo dõi lịch và đường đi của từng ngày.',
      preview: true,
    }],
    [{
      selector: '[data-guide="day-route"]',
      title: 'Khu vực bản đồ & nút Lộ trình',
      description: 'Bấm "Lộ trình" trên đầu bản đồ để vẽ đường nối các điểm theo thứ tự giờ và mở chỉ đường từng ngày trên Google Maps.',
      preview: true,
    }],
    [customizeStep, { ...customizeStep, selector: '[data-guide="customize-trip"]' }],
    [{
      selector: '[data-guide="trip-menu"]',
      highlightSelector: '[data-guide="transport-compare"]',
      title: 'Chỉnh theo ngày',
      description: 'Mở mục này để so sánh chênh lệch km, CO₂e giữa các phương tiện và tùy chỉnh phương tiện riêng cho từng ngày hoặc từng chặng.',
      beforeEnter: (trigger) => openCustomizeDrawerFromMenu(trigger),
      afterExit: () => safeClickClose('button[aria-label="Đóng bảng tùy chỉnh"]'),
    }],
    [{
      selector: '[data-guide="trip-notifications"]',
      highlightSelector: 'div[role="dialog"][aria-label="Thông báo & thời tiết chuyến đi"]',
      title: 'Thời tiết từng ngày & gợi ý đổi điểm',
      description: 'Xem dự báo nắng mưa theo từng ngày tại Đà Nẵng – Huế và nhận gợi ý đổi điểm ngoài trời sang điểm trong nhà khi có mưa.',
      beforeEnter: (trigger) => safeClickIfClosed(trigger, 'div[role="dialog"][aria-label="Thông báo & thời tiết chuyến đi"]'),
      afterExit: () => safeClickClose('button[aria-label="Đóng thông báo"]'),
    }],
    [{
      selector: '[data-guide="trip-notifications"]',
      highlightSelector: 'section[aria-labelledby="eco-packing-title"]',
      title: 'Hành trang xanh thông minh',
      description: 'Checklist đồ dùng thực tế tự động điều chỉnh theo nắng mưa từng ngày (kem chống nắng, áo mưa, bình nước...) và cho phép hẹn giờ nhắc.',
      beforeEnter: (trigger) => {
        if (!findAnyVisibleElement('section[aria-labelledby="eco-packing-title"]')) {
          if (!findAnyVisibleElement('[data-guide="eco-packing"]')) {
            trigger.click();
          }
          window.setTimeout(() => {
            findAnyVisibleElement('[data-guide="eco-packing"]')?.click();
          }, 60);
        }
      },
      afterExit: () => safeClickClose('button[aria-label="Đóng checklist hành trang"]', true),
    }],
  ],
  calendar: [
    [{
      selector: '[aria-label="Tuần sau"]',
      title: 'Xem lịch theo tuần',
      description: 'Dùng hai mũi tên để chuyển tuần và bấm vào từng khối giờ để kiểm tra hoặc chỉnh thời gian.',
    }],
    [customizeStep, { ...customizeStep, selector: '[data-guide="customize-trip"]' }],
  ],
};

export function getGuideSteps(scope: GuideScope) {
  return (steps[scope] ?? []).flatMap((options) => {
    for (const step of options) {
      const target = findVisibleElement(step.selector);
      if (target) return [{ ...step, target }];
    }
    return [];
  });
}

export type GuideStep = ReturnType<typeof getGuideSteps>[number];
