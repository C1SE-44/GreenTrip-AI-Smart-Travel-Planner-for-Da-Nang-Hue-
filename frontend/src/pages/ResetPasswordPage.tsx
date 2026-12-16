import { useState, type FormEvent } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { CheckCircle2, XCircle, Loader2, ArrowRight, KeyRound } from 'lucide-react';
import AuthLayout from '@/components/layout/AuthLayout';
import { AppPillButton } from '@/components/ui';
import PasswordStrengthField from '@/components/auth/PasswordStrengthField';
import { resetPassword, ApiError } from '@/services/auth';

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') || '';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!token) {
      setError('Thiếu mã xác thực đặt lại mật khẩu.');
      return;
    }
    if (newPassword.trim().length < 8) {
      setError('Mật khẩu mới phải có ít nhất 8 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await resetPassword(token, newPassword);
      setSuccessMessage(res.message || 'Đặt lại mật khẩu thành công.');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Không thể đặt lại mật khẩu. Vui lòng thử lại.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      image="/images/empty-trips/front-sea.jpg"
      imageAlt="Phong cảnh du lịch xanh Đà Nẵng - Huế"
      slogan="Khám phá di sản và thiên nhiên xanh bền vững."
      benefits={[
        'Bảo mật tài khoản bằng liên kết dùng một lần qua Gmail',
        'Tạo và cá nhân hóa lịch trình Đà Nẵng - Huế trong 30 giây',
        'Đồng bộ chuyến đi trên mọi thiết bị của bạn',
      ]}
      ecoStat={{ score: 95, co2: '6,4 kg' }}
    >
      <div className="py-2">
        {!token ? (
          <div className="text-center py-4">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-rose-50 text-rose-700 border border-rose-200">
              <XCircle size={28} aria-hidden="true" />
            </div>
            <h2 className="font-heading text-2xl font-bold tracking-tight text-neutral-950">
              Liên kết không hợp lệ
            </h2>
            <p className="mt-2 text-sm text-neutral-600 mb-6">
              Vui lòng yêu cầu gửi lại liên kết đặt lại mật khẩu từ màn hình đăng nhập.
            </p>
            <AppPillButton variant="primary" size="md" onClick={() => navigate('/login')}>
              Về đăng nhập
            </AppPillButton>
          </div>
        ) : successMessage ? (
          <div className="text-center py-4">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              <CheckCircle2 size={30} aria-hidden="true" />
            </div>
            <h2 className="font-heading text-2xl font-bold tracking-tight text-neutral-950">
              Đổi mật khẩu thành công
            </h2>
            <p className="mt-2 text-sm text-neutral-700 mb-6 leading-relaxed">
              {successMessage}
            </p>
            <AppPillButton
              variant="primary"
              size="md"
              onClick={() => navigate('/login')}
              className="inline-flex items-center gap-2"
            >
              <span>Đăng nhập ngay</span>
              <ArrowRight size={16} aria-hidden="true" />
            </AppPillButton>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="text-center mb-2">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                <KeyRound size={22} aria-hidden="true" />
              </div>
              <h2 className="font-heading text-2xl font-bold tracking-tight text-neutral-950">
                Đặt lại mật khẩu
              </h2>
            </div>

            <PasswordStrengthField
              id="reset-new-password"
              name="newPassword"
              label="Mật khẩu mới"
              value={newPassword}
              autoComplete="new-password"
              placeholder="Nhập mật khẩu mới (từ 8 ký tự)"
              showStrength
              onChange={(val) => {
                setNewPassword(val);
                if (error) setError('');
              }}
            />

            <PasswordStrengthField
              id="reset-confirm-password"
              name="confirmPassword"
              label="Xác nhận mật khẩu"
              value={confirmPassword}
              autoComplete="new-password"
              placeholder="Nhập lại mật khẩu mới"
              onChange={(val) => {
                setConfirmPassword(val);
                if (error) setError('');
              }}
            />

            {error && (
              <p role="alert" className="rounded-xl bg-rose-50 border border-rose-200 py-2.5 px-3.5 text-xs font-medium text-rose-800 text-center">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-12 rounded-full py-3 text-[15px] font-semibold text-white bg-emerald-800 hover:bg-emerald-900 transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {submitting && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
              <span>Lưu mật khẩu</span>
            </button>
          </form>
        )}
      </div>
    </AuthLayout>
  );
}
