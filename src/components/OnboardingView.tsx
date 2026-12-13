import React, { useState } from "react";
import { ArrowRight, Shield } from "lucide-react";

interface OnboardingViewProps {
  onSaveName: (name: string) => void;
}

export const OnboardingView: React.FC<OnboardingViewProps> = ({ onSaveName }) => {
  const [nameInput, setNameInput] = useState("");
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [bannerFailed, setBannerFailed] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameInput.trim();
    if (!cleaned) return;
    onSaveName(cleaned);
  };

  return (
    <div className="relative flex min-h-[calc(100vh-65px)] w-full items-center justify-center overflow-hidden bg-[#0B0F17] px-6 py-12">
      {!bannerFailed ? (
        <img
          src="/src/assets/images/command_deck_banner_1797098966289.jpg"
          alt="Command deck interior"
          referrerPolicy="no-referrer"
          onError={() => setBannerFailed(true)}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
        />
      ) : null}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0F17] via-[#0B0F17]/80 to-[#0B0F17]/60" />

      <div className="sci-brackets relative z-10 w-full max-w-4xl p-2">
        <div className="sci-chamfer grid w-full grid-cols-1 items-stretch overflow-hidden lg:grid-cols-12">
          <div className="relative flex min-h-[260px] flex-col justify-end overflow-hidden border-b border-[#1E4E79]/70 bg-[#0A1322] lg:col-span-5 lg:border-r lg:border-b-0">
            {!avatarFailed ? (
              <img
                src="/src/assets/images/optimus_avatar_1797098966994.jpg"
                alt="Optimus Prime portrait"
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full min-h-[260px] flex-col items-center justify-center bg-[#091220] p-8 text-center">
                <Shield className="h-12 w-12 text-[#EF4444]" />
                <p className="mt-3 font-mono text-base font-semibold uppercase tracking-wider text-[#F1F5F9]">
                  Optimus Prime
                </p>
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#060B14] via-[#060B14]/75 to-transparent p-5">
              <p className="font-mono text-base font-semibold uppercase tracking-wider text-[#F1F5F9]">
                Optimus Prime
              </p>
              <p className="font-mono text-[11px] uppercase tracking-wider text-[#38BDF8]">
                Hindi &amp; Hinglish Companion · Wake Word Ready
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-center p-8 lg:col-span-7 lg:p-10">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#38BDF8]">
              COMM LINK // FIRST-TIME SETUP
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#F1F5F9] sm:text-4xl [text-wrap:balance]">
              Swagat hai mere dost! Pehli baar mil rahe hain.
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-300">
              Main Optimus Prime hoon — tumhara dost aur problem solver. Shuru karne ke liye apna naam batayein taaki main tumhe yaad rakh sakun.
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="onboarding-name"
                  className="block font-mono text-xs font-medium uppercase tracking-wider text-[#38BDF8]"
                >
                  Apna naam likhein
                </label>
                <div className="sci-chamfer-sm sci-chamfer-composer mt-2">
                  <input
                    id="onboarding-name"
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="Jaise: Ankit, Priya, Rahul..."
                    autoFocus
                    className="w-full bg-transparent px-4 py-3 text-base text-[#F1F5F9] placeholder-slate-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <button
                  type="submit"
                  disabled={!nameInput.trim()}
                  className="sci-chamfer-sm sci-chamfer-btn-primary inline-flex items-center gap-2 px-5 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#F1F5F9] transition-opacity disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  Continue
                  <ArrowRight className="h-4 w-4" />
                </button>
                <span className="font-mono text-[11px] text-slate-400">
                  Saved locally · Admin PIN se kabhi bhi reset karein
                </span>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
