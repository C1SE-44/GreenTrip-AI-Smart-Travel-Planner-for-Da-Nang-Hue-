import { BotAvatar } from 'bot-avatars';

export interface GreenBotAvatarProps {
  state?: 'default' | 'working' | 'sleeping';
  size?: number;
  className?: string;
}

export default function GreenBotAvatar({
  state = 'default',
  size = 36,
  className = '',
}: GreenBotAvatarProps) {
  return (
    <BotAvatar
      type="flower"
      state={state}
      size={size}
      color="#10b981"
      saturation={2.1}
      className={className}
      aria-label="Trợ lý hướng dẫn GreenTrip"
    />
  );
}
