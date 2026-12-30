"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  CreditCard,
  HardDrive,
  Landmark,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Users,
  WifiOff,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";

const PENDING_TX_PREFIX = "kinkeep_pending_tx_";
const LAST_VERIFIED_TX_STORAGE_KEY = "kinkeep_last_verified_tx";
const PENDING_TX_MAX_AGE_MS = 2 * 60 * 60 * 1000;
const AUTO_CHECK_DELAYS_MS = [3000, 5000, 8000, 12000, 20000];

interface Plan {
  slug: string;
  name: string;
  tagline?: string;
  price_etb: string;
  billing_interval: string;
  storage_limit_gb: number;
  member_limit: number;
}

interface PendingTx {
  ref: string;
  plan: string;
  url: string;
  ts: number;
}

type Method = "CHAPA" | "BANK_TRANSFER";
type ReturnState = "checking" | "pending" | "failed" | "unreachable";

const CARD =
  "rounded-3xl border border-[#EAE3D6] bg-white shadow-sm dark:border-[#342B22] dark:bg-[#1D1814]";
const MUTED = "text-[#736B5E] dark:text-[#B9AA95]";
const INPUT =
  "w-full rounded-xl border border-[#EAE3D6] bg-white p-3 text-sm outline-none focus:border-[#C18B58] focus:ring-2 focus:ring-[#C18B58]/20 dark:border-[#342B22] dark:bg-[#14110E]";
const PRIMARY_BTN =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-[#9C6635] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#8E5C36] disabled:cursor-not-allowed disabled:opacity-50";
const SECONDARY_BTN =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-[#EAE3D6] bg-white px-6 py-3 text-sm font-semibold transition hover:border-[#C18B58] disabled:opacity-50 dark:border-[#342B22] dark:bg-[#221C17]";

function readPending(slug: string): PendingTx | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(`${PENDING_TX_PREFIX}${slug}`) || "null");
    if (parsed?.ref && Date.now() - Number(parsed.ts) < PENDING_TX_MAX_AGE_MS) return parsed;
  } catch {
    // Unreadable entry: treated as absent and removed below
  }
  clearPending(slug);
  return null;
}

function clearPending(slug: string) {
  localStorage.removeItem(`${PENDING_TX_PREFIX}${slug}`);
}

function newAttemptKey() {
  return `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function BillingCheckoutContent() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const slug = (params?.familySlug as string) || "";
  const { t, tr, language } = useLanguage();
  const { refreshAccess } = useWorkspaceAccess();

  const planParam = searchParams.get("plan") || "";
  const urlRef = (
    searchParams.get("tx_ref") ||
    searchParams.get("trx_ref") ||
    searchParams.get("ref") ||
    ""
  ).trim();

  const [plan, setPlan] = useState<Plan | null>(null);
  const [subscription, setSubscription] = useState<any>(null);
  const [chapaReady, setChapaReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [method, setMethod] = useState<Method>("CHAPA");
  const [bankName, setBankName] = useState("Commercial Bank of Ethiopia (CBE)");
  const [bankRef, setBankRef] = useState("");
  const [bankNote, setBankNote] = useState("");
  const [bankSubmittedRef, setBankSubmittedRef] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [returnRef, setReturnRef] = useState("");
  const [returnState, setReturnState] = useState<ReturnState>("checking");
  const [resumeUrl, setResumeUrl] = useState("");
  const [autoChecks, setAutoChecks] = useState(0);
  const startedRef = useRef("");
  const attemptKey = useRef("");
  const refreshAccessRef = useRef(refreshAccess);
  refreshAccessRef.current = refreshAccess;

  const checkPayment = useCallback(
    async (reference: string) => {
      setReturnState("checking");
      const res = await apiRequest(`/api/v1/families/by-slug/${slug}/payments/verify/`, {
        method: "POST",
        body: JSON.stringify({ reference }),
      });
      if (res.success && res.data) {
        clearPending(slug);
        try {
          sessionStorage.setItem(LAST_VERIFIED_TX_STORAGE_KEY, JSON.stringify(res.data));
        } catch {
          // The success page reloads the record when it is not cached
        }
        refreshAccessRef.current();
        router.replace(`/${slug}/billing/success?ref=${encodeURIComponent(reference)}`);
        return;
      }
      const code = res.error?.code;
      if (code === "PAYMENT_FAILED") {
        clearPending(slug);
        setReturnState("failed");
      } else if (code === "PAYMENT_PENDING") {
        setReturnState("pending");
      } else if (code === "AWAITING_ADMIN_VERIFICATION") {
        setBankSubmittedRef(reference);
        setReturnRef("");
      } else if (code === "NOT_FOUND") {
        clearPending(slug);
        setReturnRef("");
        setError("We could not find that payment. You can start a new one below.");
      } else {
        setReturnState("unreachable");
      }
    },
    [slug, router]
  );

  // The result card replaces a longer form, so start it at the top.
  useEffect(() => {
    if (bankSubmittedRef) window.scrollTo({ top: 0 });
  }, [bankSubmittedRef]);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    async function load() {
      setLoading(true);
      setLoadFailed(false);
      const pending = readPending(slug);
      const [planRes, gatewayRes, subRes, txRes] = await Promise.all([
        apiRequest(`/api/v1/subscriptions/plans/`),
        apiRequest(`/api/v1/families/by-slug/${slug}/payments/gateway-status/`),
        apiRequest(`/api/v1/families/by-slug/${slug}/subscription/`),
        urlRef ? apiRequest(`/api/v1/families/by-slug/${slug}/payments/transactions/`) : null,
      ]);
      if (!active) return;
      setLoading(false);
      if (!planRes.success || !Array.isArray(planRes.data)) {
        setLoadFailed(true);
        return;
      }
      const tx = Array.isArray(txRes?.data)
        ? txRes.data.find((item: any) => item.reference === urlRef)
        : null;
      const wantedPlan = planParam || tx?.plan_slug || pending?.plan || "";
      setPlan(planRes.data.find((p: Plan) => p.slug === wantedPlan) || null);
      if (subRes.success) setSubscription(subRes.data);
      const ready = gatewayRes.success ? Boolean(gatewayRes.data?.chapa?.configured) : true;
      setChapaReady(ready);
      if (!ready) setMethod("BANK_TRANSFER");

      // Back from Chapa: the reference is in the URL, or was stored for this same plan
      const reference = urlRef || (pending && pending.plan === wantedPlan ? pending.ref : "");
      if (reference && startedRef.current !== reference) {
        startedRef.current = reference;
        setResumeUrl(tx?.checkout_url || (pending?.ref === reference ? pending.url : "") || "");
        setAutoChecks(0);
        setReturnRef(reference);
        checkPayment(reference);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [slug, planParam, urlRef, reloadKey, checkPayment]);

  // Wallet payments can settle a few seconds after the customer returns
  useEffect(() => {
    if (!returnRef || returnState !== "pending" || autoChecks >= AUTO_CHECK_DELAYS_MS.length) return;
    const timer = setTimeout(() => {
      setAutoChecks((n) => n + 1);
      checkPayment(returnRef);
    }, AUTO_CHECK_DELAYS_MS[autoChecks]);
    return () => clearTimeout(timer);
  }, [returnRef, returnState, autoChecks, checkPayment]);

  // Pressing Back on Chapa can restore this page with its button still busy
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setBusy(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const payWithChapa = async () => {
    if (!plan || busy) return;
    setBusy(true);
    setError("");
    // Reused after a network error so a retry cannot open two payments
    attemptKey.current = attemptKey.current || newAttemptKey();
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/payments/checkout/`, {
      method: "POST",
      headers: { "X-Idempotency-Key": attemptKey.current },
      body: JSON.stringify({
        plan_slug: plan.slug,
        provider: "CHAPA",
        return_url: `${window.location.origin}/${slug}/billing/checkout?plan=${encodeURIComponent(plan.slug)}`,
      }),
    });
    if (!res.success || !res.data?.checkout_url) {
      setBusy(false);
      setError("We could not open Chapa. You have not been charged. Please try again.");
      return;
    }
    attemptKey.current = "";
    const pending: PendingTx = {
      ref: res.data.reference,
      plan: plan.slug,
      url: res.data.checkout_url,
      ts: Date.now(),
    };
    localStorage.setItem(`${PENDING_TX_PREFIX}${slug}`, JSON.stringify(pending));
    window.location.assign(res.data.checkout_url);
  };

  const submitBankTransfer = async () => {
    if (!plan || busy) return;
    setBusy(true);
    setError("");
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/payments/bank-transfer/`, {
      method: "POST",
      body: JSON.stringify({
        plan_slug: plan.slug,
        bank_name: bankName,
        bank_reference: bankRef.trim(),
        currency: "ETB",
        evidence_note: bankNote.trim(),
      }),
    });
    setBusy(false);
    if (!res.success) {
      setError(res.error?.message || "Failed to submit bank transfer reference.");
      return;
    }
    setBankSubmittedRef(res.data?.reference || "");
  };

  const startOver = () => {
    clearPending(slug);
    setReturnRef("");
    setError("");
    if (plan) router.replace(`/${slug}/billing/checkout?plan=${encodeURIComponent(plan.slug)}`);
    else router.replace(`/${slug}/billing/plans`);
  };

  const price = `${Number(plan?.price_etb || 0).toLocaleString()} ${tr("ETB")}`;
  const isFree = Boolean(plan) && Number(plan?.price_etb) <= 0;
  const periodDays = plan?.billing_interval === "ANNUAL" ? 365 : 30;
  const hasActivePaidPlan =
    Boolean(subscription?.is_active_subscription) &&
    Boolean(subscription?.current_period_end) &&
    subscription?.plan?.slug !== "free-heritage";
  const isRenewal = hasActivePaidPlan && subscription?.plan?.slug === plan?.slug;
  const activeUntil = new Date(
    (isRenewal ? new Date(subscription.current_period_end).getTime() : Date.now()) + periodDays * 86400000
  ).toLocaleDateString(language === "am" ? "am-ET" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const step = bankSubmittedRef ? 3 : returnRef ? 2 : 1;

  let body: React.ReactNode;
  if (loading) {
    body = (
      <div className="flex justify-center py-20" role="status" aria-label={tr("Loading")}>
        <Loader2 className="h-7 w-7 animate-spin text-brand-ink" />
      </div>
    );
  } else if (bankSubmittedRef) {
    body = (
      <StatusCard
        icon={<Clock className="h-8 w-8" />}
        tone="amber"
        title={tr("Bank transfer sent for review")}
        text={tr("We will check your transfer against the bank record, then activate your plan and notify you.")}
        reference={bankSubmittedRef}
        referenceLabel={tr("Reference")}
      >
        <Link href={`/${slug}/billing`} className={PRIMARY_BTN}>
          {t("checkout.goBilling", "Go to Billing Hub")}
        </Link>
      </StatusCard>
    );
  } else if (returnRef) {
    const checking = returnState === "checking";
    const states = {
      checking: {
        icon: <Loader2 className="h-8 w-8 animate-spin" />,
        tone: "gold" as const,
        title: tr("Confirming your payment"),
        text: tr("We are checking with Chapa. This usually takes a few seconds."),
      },
      pending: {
        icon: <Clock className="h-8 w-8" />,
        tone: "amber" as const,
        title: tr("Payment not received yet"),
        text: tr("If you already approved it on your phone, it can take a minute to arrive. If you did not finish, you can continue on Chapa."),
      },
      failed: {
        icon: <AlertCircle className="h-8 w-8" />,
        tone: "red" as const,
        title: tr("Payment was not completed"),
        text: tr("Your plan has not changed. You can try again or choose another way to pay."),
      },
      unreachable: {
        icon: <WifiOff className="h-8 w-8" />,
        tone: "amber" as const,
        title: tr("We could not reach Chapa"),
        text: tr("Do not pay again until you have checked the status here."),
      },
    }[returnState];
    body = (
      <StatusCard {...states} reference={returnRef} referenceLabel={tr("Reference")}>
        {!checking && returnState !== "failed" && (
          <button type="button" onClick={() => checkPayment(returnRef)} className={PRIMARY_BTN}>
            <RefreshCw className="h-4 w-4" />
            {tr("Check payment status")}
          </button>
        )}
        {returnState === "pending" && resumeUrl && (
          <a href={resumeUrl} className={SECONDARY_BTN}>
            {tr("Continue on Chapa")}
          </a>
        )}
        {returnState === "failed" && (
          <button type="button" onClick={startOver} className={PRIMARY_BTN}>
            {tr("Try again")}
          </button>
        )}
        {returnState === "pending" && (
          <button type="button" onClick={startOver} className={`${SECONDARY_BTN} border-transparent dark:border-transparent`}>
            {tr("Start a new payment")}
          </button>
        )}
        {returnState === "unreachable" && (
          <Link href={`/support?family=${encodeURIComponent(slug)}`} className={SECONDARY_BTN}>
            {tr("Contact support")}
          </Link>
        )}
      </StatusCard>
    );
  } else if (loadFailed) {
    body = (
      <StatusCard
        icon={<WifiOff className="h-8 w-8" />}
        tone="amber"
        title={tr("Checkout didn't load")}
        text={tr("Check your connection and try again. You have not been charged.")}
      >
        <button type="button" onClick={() => setReloadKey((k) => k + 1)} className={PRIMARY_BTN}>
          {tr("Reload")}
        </button>
      </StatusCard>
    );
  } else if (!plan || isFree) {
    body = (
      <StatusCard
        icon={<CreditCard className="h-8 w-8" />}
        tone="gold"
        title={isFree ? tr("This plan is free") : tr("Choose a plan first")}
        text={
          isFree
            ? tr("There is nothing to pay. Pick a paid plan if you need more space or members.")
            : tr("Pick the plan that fits your family, then come back here to pay.")
        }
      >
        <Link href={`/${slug}/billing/plans`} className={PRIMARY_BTN}>
          {tr("See plans")}
        </Link>
      </StatusCard>
    );
  } else {
    body = (
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (method === "CHAPA") payWithChapa();
            else submitBankTransfer();
          }}
          className={`${CARD} p-5 sm:p-7`}
        >
          <h2 className="font-serif text-xl font-bold">{tr("How would you like to pay?")}</h2>

          <div role="radiogroup" aria-label={t("checkout.selectMethod", "Select Payment Method")} className="mt-5 space-y-3">
            <MethodOption
              selected={method === "CHAPA"}
              disabled={!chapaReady}
              onSelect={() => setMethod("CHAPA")}
              icon={<Smartphone className="h-5 w-5" />}
              title="Chapa"
              badge={chapaReady ? tr("Instant activation") : tr("Unavailable right now")}
              text={tr("Mobile money, bank account or card")}
            >
              <ul className="flex flex-wrap gap-2">
                {["Telebirr", "CBE Birr", "Awash", "Amole", tr("Bank cards")].map((name) => (
                  <li
                    key={name}
                    className="rounded-lg border border-[#EAE3D6] bg-white px-3 py-1.5 text-xs font-semibold dark:border-[#342B22] dark:bg-[#14110E]"
                  >
                    {name}
                  </li>
                ))}
              </ul>
              <p className={`mt-3 text-xs leading-relaxed ${MUTED}`}>
                {tr("You will finish on Chapa's secure page, then come straight back here. Adera never sees your PIN or card number.")}
              </p>
            </MethodOption>

            <MethodOption
              selected={method === "BANK_TRANSFER"}
              onSelect={() => setMethod("BANK_TRANSFER")}
              icon={<Landmark className="h-5 w-5" />}
              title={tr("Bank transfer")}
              badge={tr("Reviewed by our team")}
              text={tr("Already sent the money from your bank? Enter the reference.")}
            >
              <div className="space-y-4 text-xs">
                <p className={`leading-relaxed ${MUTED}`}>
                  {tr("Amount to transfer:")} <strong className="text-[#2B2B2B] dark:text-[#F4EDE2]">{price}</strong>.{" "}
                  {tr("Need our account number?")}{" "}
                  <Link href={`/support?family=${encodeURIComponent(slug)}`} className="font-semibold text-[#9C6635] underline dark:text-[#D9A878]">
                    {tr("Contact support")}
                  </Link>
                </p>
                <label className="block font-semibold">
                  <span className="mb-1.5 block">{tr("Bank Used")}</span>
                  <select value={bankName} onChange={(e) => setBankName(e.target.value)} className={INPUT}>
                    {["Commercial Bank of Ethiopia (CBE)", "Dashen Bank", "Awash Bank"].map((name) => (
                      <option key={name} value={name}>
                        {tr(name)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block font-semibold">
                  <span className="mb-1.5 block">{tr("Bank Transfer Reference Number")}</span>
                  <input
                    type="text"
                    data-keyboard-mode="latin"
                    required
                    minLength={4}
                    maxLength={150}
                    value={bankRef}
                    onChange={(e) => setBankRef(e.target.value)}
                    placeholder={tr("e.g. FT2634890123")}
                    className={INPUT}
                  />
                </label>
                <label className="block font-semibold">
                  <span className="mb-1.5 block">{tr("Transfer Date / Note (Optional)")}</span>
                  <input
                    type="text"
                    value={bankNote}
                    onChange={(e) => setBankNote(e.target.value)}
                    placeholder={tr("Sender name or branch")}
                    className={INPUT}
                  />
                </label>
              </div>
            </MethodOption>
          </div>

          {error && (
            <p
              role="alert"
              className="mt-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              {tr(error)}
            </p>
          )}

          <button type="submit" disabled={busy} className={`${PRIMARY_BTN} mt-6 w-full py-4 text-base`}>
            {busy ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                {method === "CHAPA" ? tr("Opening Chapa...") : tr("Sending...")}
              </>
            ) : method === "CHAPA" ? (
              <>
                <Lock className="h-4 w-4" />
                {tr("Pay with Chapa")} · {price}
              </>
            ) : (
              tr("Submit Bank Transfer for Verification")
            )}
          </button>

          <p className={`mt-4 text-center text-[12px] ${MUTED}`}>
            {tr("By completing checkout, you agree to our")}{" "}
            <Link href="/terms" className="font-semibold underline">
              {t("pub.terms", "Terms of Service")}
            </Link>{" "}
            {tr("and")}{" "}
            <Link href="/privacy" className="font-semibold underline">
              {t("pub.privacy", "Privacy Policy")}
            </Link>
          </p>
        </form>

        <aside className={`${CARD} order-first overflow-hidden lg:sticky lg:top-6 lg:order-none`}>
          <div className="bg-[#2B211A] px-6 py-6 text-[#F6F1E9]">
            <p className="text-xs text-[#D9C4A6]">{isRenewal ? tr("Renewing") : t("checkout.selectedPlan", "Selected Plan")}</p>
            <h2 className="mt-1 font-serif text-2xl font-bold">{tr(plan.name)}</h2>
            {plan.tagline && <p className="mt-1 text-xs text-[#D9C4A6]">{tr(plan.tagline)}</p>}
          </div>
          <div className="p-6 text-sm">
            <ul className="space-y-2.5">
              <li className="flex items-center gap-2.5">
                <HardDrive className="h-4 w-4 text-brand-ink" />
                {plan.storage_limit_gb} GB {tr("Storage")}
              </li>
              <li className="flex items-center gap-2.5">
                <Users className="h-4 w-4 text-brand-ink" />
                {plan.member_limit} {tr("Members")}
              </li>
              <li className="flex items-center gap-2.5">
                <Clock className="h-4 w-4 text-brand-ink" />
                {tr("Active until")} {activeUntil}
              </li>
            </ul>
            <div className="mt-5 flex items-baseline justify-between border-t border-[#EAE3D6] pt-5 dark:border-[#342B22]">
              <span className="font-semibold">{t("checkout.totalDue", "Total Due")}</span>
              <span className="font-serif text-2xl font-bold">{price}</span>
            </div>
            <p className={`mt-3 text-xs leading-relaxed ${MUTED}`}>
              {isRenewal
                ? tr("Your remaining days are kept. The new period is added after them.")
                : hasActivePaidPlan
                ? tr("Your new plan starts today and replaces your current plan, including its unused days.")
                : tr("One-time payment. We never charge you automatically.")}
            </p>
          </div>
        </aside>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F1E9] text-[#2B2B2B] dark:bg-[#14110E] dark:text-[#F4EDE2]">
      <header className="rounded-2xl border border-[#EAE3D6] bg-white px-5 py-4 shadow-sm dark:border-[#342B22] dark:bg-[#1D1814] sm:px-7">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href={`/${slug}/billing/plans`}
              aria-label={tr("Back to plans")}
              className={`rounded-lg p-2 transition hover:bg-[#F6F1E9] dark:hover:bg-[#2A221B] ${MUTED}`}
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <h1 className="font-serif text-xl font-bold">{t("checkout.title", "Secure Checkout")}</h1>
          </div>
          <ol className="hidden items-center gap-2 text-xs font-semibold sm:flex">
            {[tr("Plan"), tr("Payment"), tr("Confirmation"), tr("Done")].map((label, i) => (
              <li key={label} aria-current={i === step ? "step" : undefined} className="flex items-center gap-2">
                {i > 0 && <span className="h-px w-5 bg-[#D9CDB9] dark:bg-[#4A3D30]" />}
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${
                    i < step
                      ? "bg-[#4A7C59] text-white"
                      : i === step
                      ? "bg-[#9C6635] text-white"
                      : "border border-[#D9CDB9] dark:border-[#4A3D30]"
                  }`}
                >
                  {i < step ? <Check className="h-3 w-3" /> : i + 1}
                </span>
                <span className={i === step ? "" : MUTED}>{label}</span>
              </li>
            ))}
          </ol>
          <ShieldCheck className="h-5 w-5 text-[#3F6B4C] dark:text-[#7BC894] sm:hidden" aria-hidden />
        </div>
      </header>
      <main className="mx-auto max-w-5xl py-6">{body}</main>
    </div>
  );
}

function MethodOption({
  selected,
  disabled = false,
  onSelect,
  icon,
  title,
  badge,
  text,
  children,
}: {
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
  icon: React.ReactNode;
  title: string;
  badge: string;
  text: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`rounded-2xl border-2 transition ${
        selected
          ? "border-[#C18B58] bg-[#FDFAF5] dark:bg-[#241C15]"
          : "border-[#EAE3D6] dark:border-[#342B22]"
      } ${disabled ? "opacity-60" : ""}`}
    >
      <label className={`flex items-center gap-4 p-4 ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`}>
        <input
          type="radio"
          name="payment-method"
          checked={selected}
          disabled={disabled}
          onChange={onSelect}
          className="h-4 w-4 shrink-0 accent-[#9C6635]"
        />
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F6EADB] text-[#8E5C36] dark:bg-[#33271C] dark:text-[#D9A878]">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="text-base font-bold">{title}</span>
            <span className="rounded-full bg-[#EAF3EC] px-2.5 py-0.5 text-[12px] font-semibold text-[#3B6A49] dark:bg-[#1E3324] dark:text-[#8FD0A2]">
              {badge}
            </span>
          </span>
          <span className={`mt-0.5 block text-xs ${MUTED}`}>{text}</span>
        </span>
      </label>
      {selected && <div className="px-4 pb-5 sm:pl-[3.25rem]">{children}</div>}
    </div>
  );
}

function StatusCard({
  icon,
  tone,
  title,
  text,
  reference,
  referenceLabel,
  children,
}: {
  icon: React.ReactNode;
  tone: "gold" | "amber" | "red";
  title: string;
  text: string;
  reference?: string;
  referenceLabel?: string;
  children?: React.ReactNode;
}) {
  const tones = {
    gold: "bg-[#F6EADB] text-[#8E5C36] dark:bg-[#33271C] dark:text-[#D9A878]",
    amber: "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
    red: "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300",
  };
  return (
    <section aria-live="polite" className={`${CARD} mx-auto max-w-xl px-6 py-12 text-center sm:px-10`}>
      <div className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${tones[tone]}`}>{icon}</div>
      <h2 className="mt-5 font-serif text-2xl font-bold">{title}</h2>
      <p className={`mx-auto mt-2 max-w-md text-sm leading-relaxed ${MUTED}`}>{text}</p>
      {reference && (
        <p className={`mt-4 text-xs ${MUTED}`}>
          {referenceLabel}: <span className="font-mono font-semibold">{reference}</span>
        </p>
      )}
      {children && <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row sm:flex-wrap">{children}</div>}
    </section>
  );
}

export default function BillingCheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F6F1E9] dark:bg-[#14110E]">
          <Loader2 className="h-7 w-7 animate-spin text-brand-ink" />
        </div>
      }
    >
      <BillingCheckoutContent />
    </Suspense>
  );
}
