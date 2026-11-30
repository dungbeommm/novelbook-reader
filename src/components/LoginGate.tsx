import { ArrowRight, Eye, EyeOff, Lock, Moon, Sun } from "lucide-react";
import { useState } from "react";
import { verifyAccessPassword } from "../api";
import { BrandLogo } from "./BrandLogo";

interface LoginGateProps {
  uiTheme: "dark" | "light";
  onToggleUiTheme: () => void;
  onSuccess: () => void;
}

export function LoginGate({
  uiTheme,
  onToggleUiTheme,
  onSuccess,
}: LoginGateProps) {
  const isDark = uiTheme === "dark";
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = password.trim();
    if (!trimmed) {
      setError("Vui lòng nhập mật khẩu truy cập.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await verifyAccessPassword(trimmed);
      onSuccess();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Mật khẩu không đúng, vui lòng thử lại."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={`relative flex min-h-screen items-center justify-center px-4 py-10 transition-colors duration-300 ${
        isDark ? "bg-[#0F0F11] text-zinc-100" : "bg-[#FBFBF9] text-stone-900"
      }`}
    >
      {/* Subtle ambient glow matching web accent */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundImage:
            "radial-gradient(640px 360px at 50% 28%, var(--nb-accent-glow), transparent 72%)",
        }}
      />

      {/* Top-right theme toggle */}
      <button
        type="button"
        onClick={onToggleUiTheme}
        aria-label={isDark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
        className={`fixed right-5 top-5 inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
          isDark
            ? "border-white/10 bg-[#16161A] text-zinc-300 hover:border-white/25 hover:text-white"
            : "border-stone-200/90 bg-white text-stone-600 shadow-xs hover:border-stone-300 hover:text-stone-900"
        }`}
      >
        {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>

      <div
        className={`animate-modal-in relative w-full max-w-[390px] rounded-3xl border p-7 sm:p-8 ${
          isDark
            ? "border-white/10 bg-[#16161A]/95 shadow-[0_24px_64px_-16px_rgba(0,0,0,0.85)]"
            : "border-stone-200/85 bg-white/95 shadow-[0_20px_56px_-16px_rgba(28,25,23,0.12)]"
        }`}
      >
        <div className="flex flex-col items-center text-center">
          <div className="flex items-center gap-2.5">
            <BrandLogo isDark={isDark} className="h-10 w-10" />
            <span className="text-[20px] font-bold tracking-tight">
              NovelBook
            </span>
          </div>

          <h1 className="mt-5 text-[18px] font-bold tracking-tight">
            Đăng nhập truy cập
          </h1>
          <p
            className={`mt-1.5 text-[13.5px] leading-relaxed ${
              isDark ? "text-zinc-400" : "text-stone-500"
            }`}
          >
            Nhập mật khẩu để mở kho truyện và tiếp tục đọc.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="nb-access-pass" className="sr-only">
              Mật khẩu truy cập
            </label>
            <div className="relative">
              <Lock
                className={`pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${
                  isDark ? "text-zinc-500" : "text-stone-400"
                }`}
              />
              <input
                id="nb-access-pass"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                autoFocus
                autoComplete="current-password"
                placeholder="Nhập mật khẩu..."
                className={`h-11 w-full rounded-xl border pl-10 pr-10 text-[14px] transition-colors focus:outline-none ${
                  error
                    ? isDark
                      ? "border-red-500/60 bg-red-500/10 text-zinc-100 placeholder:text-zinc-500"
                      : "border-red-400 bg-red-50/50 text-stone-900 placeholder:text-stone-400"
                    : isDark
                    ? "border-white/10 bg-[#101013] text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--nb-accent-border)]"
                    : "border-stone-200 bg-[#F7F6F3] text-stone-900 placeholder:text-stone-400 focus:border-[var(--nb-accent-border)] focus:bg-white"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                className={`absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 transition-colors ${
                  isDark
                    ? "text-zinc-400 hover:text-zinc-200"
                    : "text-stone-400 hover:text-stone-700"
                }`}
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>

            {error && (
              <p className="animate-fade-in mt-2 text-[12.5px] font-medium text-red-500">
                {error}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--nb-accent)] px-4 text-[14px] font-semibold text-white shadow-[0_8px_20px_-6px_var(--nb-accent-shadow)] transition-all duration-200 hover:bg-[var(--nb-accent-hover)] active:scale-[0.99] disabled:opacity-60"
          >
            <span>{submitting ? "Đang kiểm tra..." : "Mở khóa trang web"}</span>
            {!submitting && <ArrowRight className="h-4 w-4" />}
          </button>
        </form>
      </div>
    </div>
  );
}
