import { BotAvatar } from 'bot-avatars';

export interface GreenBotAvatarProps {
  state?: 'default' | 'working' | 'sleeping';
  size?: number;
  className?: string;
}

export default function GreenBotAvatar({
  size = 36,
  className = '',
}: GreenBotAvatarProps) {
  return (
    <BotAvatar
      type="flower"
      state="default"
      size={size}
      color="#2FCB7A"
      className={className}
      aria-label="Trợ lý hướng dẫn GreenTrip"
    />
  );
}
