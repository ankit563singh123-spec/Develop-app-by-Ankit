import React, { useState } from "react";
import { Lock, RotateCcw, ShieldCheck, Trash2, X } from "lucide-react";

interface AdminModalProps {
  isOpen: boolean;
  userName: string | null;
  wakeWordRequired: boolean;
  onClose: () => void;
  onResetUserName: () => void;
  onClearHistory: () => void;
  onToggleWakeWord: (enabled: boolean) => void;
}

export const AdminModal: React.FC<AdminModalProps> = ({
  isOpen,
  userName,
  wakeWordRequired,
  onClose,
  onResetUserName,
  onClearHistory,
  onToggleWakeWord,
}) => {
  const [pin, setPin] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleClose = () => {
    setPin("");
    setError(null);
    setNotice(null);
    setUnlocked(false);
    onClose();
  };

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim()) {
      setError("Admin PIN dalein.");
      return;
    }
    setChecking(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pin.trim() }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) {
        setError(data.error || "Galat PIN! Sirf admin hi changes kar sakta hai.");
      } else {
        setUnlocked(true);
        setPin("");
      }
    } catch {
      setError("Server se connect nahi ho paya. Dobara koshish karein.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060B14]/88 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-modal-title"
    >
      <div className="sci-brackets w-full max-w-md p-2">
        <div className="sci-chamfer w-full p-6 text-[#F1F5F9]">
          <div className="flex items-start justify-between gap-4 border-b border-[#1E4E79]/65 pb-4">
            <div className="flex items-center gap-3">
              <div className="sci-chamfer-sm flex h-10 w-10 items-center justify-center text-[#EF4444]">
                {unlocked ? <ShieldCheck className="h-5 w-5 text-[#38BDF8]" /> : <Lock className="h-5 w-5" />}
              </div>
              <div>
                <h2
                  id="admin-modal-title"
                  className="font-mono text-base font-semibold uppercase tracking-wider text-[#F1F5F9]"
                >
                  Admin Lock
                </h2>
                <p className="font-mono text-[11px] uppercase tracking-wider text-[#38BDF8]">
                  {unlocked ? "Access granted · Controls active" : "PIN verification required"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="sci-chamfer-sm p-2 text-slate-400 transition-colors hover:text-[#F1F5F9] focus-visible:outline-2 focus-visible:outline-[#38BDF8]"
              aria-label="Close admin panel"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {!unlocked ? (
            <form onSubmit={handleVerifyPin} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="admin-pin-input"
                  className="block font-mono text-xs font-medium uppercase tracking-wider text-[#38BDF8]"
                >
                  Admin PIN dalein
                </label>
                <p className="mt-1 text-xs text-slate-400">
                  Default PIN <span className="font-mono text-[#F1F5F9]">1234</span> hai jab tak server par custom PIN set na ho.
                </p>
                <div className="sci-chamfer-sm sci-chamfer-composer mt-3">
                  <input
                    id="admin-pin-input"
                    type="password"
                    inputMode="numeric"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="Enter PIN"
                    autoFocus
                    className="w-full bg-transparent px-3.5 py-2.5 font-mono text-sm text-[#F1F5F9] placeholder-slate-500 focus:outline-none"
                  />
                </div>
              </div>

              {error && (
                <p className="sci-chamfer-sm sci-chamfer-red px-3 py-2 text-xs text-red-200">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="sci-chamfer-sm px-4 py-2 font-mono text-xs font-medium uppercase tracking-wider text-slate-300 transition-colors hover:text-[#F1F5F9] whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={checking}
                  className="sci-chamfer-sm sci-chamfer-btn-primary px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#F1F5F9] transition-opacity disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {checking ? "Checking..." : "Unlock"}
                </button>
              </div>
            </form>
          ) : (
            <div className="mt-5 space-y-4">
              {notice && (
                <p className="sci-chamfer-sm px-3 py-2 font-mono text-xs text-[#38BDF8]">
                  {notice}
                </p>
              )}

              <div className="space-y-3">
                <div className="sci-chamfer-sm flex items-center justify-between gap-4 p-3.5">
                  <div>
                    <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#F1F5F9]">
                      Wake Word Enforcement
                    </p>
                    <p className="text-xs text-slate-400">
                      Require &ldquo;Optimus&rdquo; or &ldquo;Prime&rdquo; in every prompt
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onToggleWakeWord(!wakeWordRequired);
                      setNotice(
                        !wakeWordRequired
                          ? "Wake word requirement enabled."
                          : "Direct chat mode enabled."
                      );
                    }}
                    className={`sci-chamfer-sm px-3 py-1.5 font-mono text-xs font-semibold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                      wakeWordRequired
                        ? "text-[#38BDF8]"
                        : "text-slate-300 hover:text-[#F1F5F9]"
                    }`}
                  >
                    {wakeWordRequired ? "On" : "Off"}
                  </button>
                </div>

                <div className="sci-chamfer-sm flex items-center justify-between gap-4 p-3.5">
                  <div>
                    <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#F1F5F9]">
                      Naam reset karein
                    </p>
                    <p className="text-xs text-slate-400">
                      Current user: {userName || "Not set"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onResetUserName();
                      handleClose();
                    }}
                    className="sci-chamfer-sm sci-chamfer-red inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-xs font-medium uppercase tracking-wider text-red-200 transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset Name
                  </button>
                </div>

                <div className="sci-chamfer-sm flex items-center justify-between gap-4 p-3.5">
                  <div>
                    <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#F1F5F9]">
                      Clear Chat History
                    </p>
                    <p className="text-xs text-slate-400">Remove all messages from this session</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClearHistory();
                      setNotice("Conversation history cleared.");
                    }}
                    className="sci-chamfer-sm inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-xs font-medium uppercase tracking-wider text-slate-200 transition-colors hover:text-[#38BDF8] whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear
                  </button>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="sci-chamfer-sm px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#38BDF8] transition-colors hover:text-[#F1F5F9] whitespace-nowrap shrink-0"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
