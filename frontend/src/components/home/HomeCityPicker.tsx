import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

type City = 'all' | 'Đà Nẵng' | 'Huế';
const cities: { value: City; label: string }[] = [
  { value: 'all', label: 'Đà Nẵng & Huế' },
  { value: 'Đà Nẵng', label: 'Đà Nẵng' },
  { value: 'Huế', label: 'Huế' },
];

export default function HomeCityPicker({ value, onChange }: {
  value: City;
  onChange: (city: City) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const open = () => {
    const bounds = trigger.current?.getBoundingClientRect();
    if (bounds) setPosition({
      top: Math.max(8, Math.min(bounds.bottom + 8, window.innerHeight - 150)),
      left: Math.max(8, Math.min(bounds.left, window.innerWidth - 248)),
    });
  };
  const closeAndFocus = () => {
    setPosition(null);
    trigger.current?.focus();
  };

  useEffect(() => {
    if (!position) return;
    menu.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !trigger.current?.contains(target)) setPosition(null);
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setPosition(null);
        trigger.current?.focus();
      }
    };
    const dismiss = () => setPosition(null);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', dismiss);
    window.addEventListener('scroll', dismiss, { capture: true, passive: true });
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('scroll', dismiss, true);
    };
  }, [position]);

  const navigate = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Tab') {
      closeAndFocus();
      return;
    }
    const items = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    let next: number;
    if (event.key === 'ArrowDown') next = (current + 1) % items.length;
    else if (event.key === 'ArrowUp') next = (current - 1 + items.length) % items.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else return;
    event.preventDefault();
    items[next]?.focus();
  };

  return <>
    <button ref={trigger} id="home-city-select" type="button"
      className="inline-flex min-h-9 items-center gap-2 rounded-full text-xs font-semibold text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
      aria-label="Chọn điểm đến" aria-haspopup="menu" aria-expanded={!!position}
      aria-controls={position ? 'home-city-menu' : undefined}
      onClick={() => position ? setPosition(null) : open()}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          open();
        }
      }}>
      {cities.find((city) => city.value === value)?.label}
      <ChevronDown size={14} aria-hidden="true" />
    </button>
    {position && createPortal(
      <div ref={menu} id="home-city-menu" role="menu" aria-label="Điểm đến"
        className="gt-apple-menu gt-home-city-menu" style={position} onKeyDown={navigate}>
        {cities.map((city) => <button key={city.value} type="button" role="menuitemradio"
          aria-checked={value === city.value}
          onClick={() => { onChange(city.value); closeAndFocus(); }}>
          {city.label}{value === city.value && <Check size={16} aria-hidden="true" />}
        </button>)}
      </div>, document.body,
    )}
  </>;
}
