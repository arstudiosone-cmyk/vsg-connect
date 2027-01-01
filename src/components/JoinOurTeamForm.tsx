import { useId, useState, type FormEvent } from 'react';
import { CheckCircle2, Send, ShieldCheck } from 'lucide-react';
import { submitTeamApplicationPublic } from '../services/firestoreService';
import type { Language } from '../types/vsg';
import {
  buildTeamApplicationFingerprint,
  checkApplicationCooldown,
  JOIN_ACCURACY_LABEL,
  JOIN_AREAS_OF_INTEREST,
  JOIN_SUCCESS_MESSAGE,
  JOIN_VOLUNTARY_TERMS_LABEL,
  recordApplicationCooldown,
  validateTeamApplicationInput,
} from '../utils/aboutAndPageBuilder';
import { handleApiError } from '../utils/errorClassification';
import { Button, FieldInput, FieldTextarea, GlassCard } from './ui/GlassPrimitives';

interface JoinOurTeamFormProps {
  lang: Language;
  applicationsOpen?: boolean;
}

export function JoinOurTeamForm({ lang, applicationsOpen = true }: JoinOurTeamFormProps) {
  const formId = useId();

  const [fullName, setFullName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [email, setEmail] = useState('');
  const [livingInGoidhoo, setLivingInGoidhoo] = useState<boolean | null>(true);
  const [areasOfInterest, setAreasOfInterest] = useState<string[]>([]);
  const [reasonToJoin, setReasonToJoin] = useState('');
  const [skillsExperience, setSkillsExperience] = useState('');
  const [availability, setAvailability] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [acceptedVoluntaryTerms, setAcceptedVoluntaryTerms] = useState(false);
  const [confirmedAccuracy, setConfirmedAccuracy] = useState(false);

  const [status, setStatus] = useState<'idle' | 'submitting' | 'submitted' | 'error'>('idle');
  const [errors, setErrors] = useState<string[]>([]);

  const toggleArea = (area: string) => {
    setAreasOfInterest((prev) =>
      prev.includes(area) ? prev.filter((item) => item !== area) : [...prev, area],
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (status === 'submitting') return;

    const validation = validateTeamApplicationInput({
      fullName,
      contactNumber,
      email,
      livingInGoidhoo,
      areasOfInterest,
      reasonToJoin,
      skillsExperience,
      availability,
      portfolioUrl,
      acceptedVoluntaryTerms,
      confirmedAccuracy,
    });

    if (!validation.valid) {
      setStatus('error');
      setErrors(validation.errors);
      return;
    }

    const fingerprint = buildTeamApplicationFingerprint(fullName, contactNumber);
    let safeStorage: Storage | null = null;
    try {
      safeStorage = typeof window !== 'undefined' ? window.localStorage : null;
    } catch {
      safeStorage = null;
    }
    const cooldown = checkApplicationCooldown(
      fingerprint,
      Date.now(),
      safeStorage,
    );
    if (!cooldown.allowed) {
      setStatus('error');
      setErrors([cooldown.reason || 'Please wait before submitting another application.']);
      return;
    }

    setStatus('submitting');
    setErrors([]);

    try {
      await submitTeamApplicationPublic({
        fullName,
        contactNumber,
        email,
        livingInGoidhoo,
        areasOfInterest,
        reasonToJoin,
        skillsExperience,
        availability,
        portfolioUrl,
        acceptedVoluntaryTerms,
        confirmedAccuracy,
      });

      recordApplicationCooldown(
        fingerprint,
        Date.now(),
        safeStorage,
      );

      setStatus('submitted');
      setFullName('');
      setContactNumber('');
      setEmail('');
      setAreasOfInterest([]);
      setReasonToJoin('');
      setSkillsExperience('');
      setAvailability('');
      setPortfolioUrl('');
      setAcceptedVoluntaryTerms(false);
      setConfirmedAccuracy(false);
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'teamApplication.submit',
        fallbackMessage: 'Could not submit your application right now. Please try again in a moment.',
      });
      setStatus('error');
      setErrors([userMessage]);
    }
  };

  if (!applicationsOpen) {
    return (
      <GlassCard variant="solid" className="p-6 sm:p-8 text-center space-y-2">
        <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
          {lang === 'dv'
            ? 'ޓީމަށް އެދި ހުށަހެޅުން މިވަގުތު ބަންދުކުރެވިފައި'
            : 'Applications Are Currently Paused'}
        </p>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
          {lang === 'dv'
            ? 'މިވަގުތު އައު އެޕްލިކޭޝަންތައް ބަލައިގަތުން މެދުކަނޑާލެވިފައިވެއެވެ. ފަހުން އަލުން ބައްލަވާލައްވާށެވެ.'
            : 'New contributor applications are temporarily paused. Please check back later or connect with us through our community channels.'}
        </p>
      </GlassCard>
    );
  }

  if (status === 'submitted') {
    return (
      <GlassCard
        variant="solid"
        className="p-6 sm:p-8 border-emerald-500/35 bg-emerald-50/70 dark:bg-emerald-950/25 space-y-4"
      >
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-2">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
              {lang === 'dv' ? 'ތިޔަ ފޮނުއްވި ފޯމު ލިބިއްޖެ' : 'Application Received'}
            </h3>
            <p className="text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed">
              {JOIN_SUCCESS_MESSAGE}
            </p>
          </div>
        </div>
        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setStatus('idle');
              setErrors([]);
            }}
          >
            {lang === 'dv' ? 'އެހެން ފޯމެއް ފޮނުވުމަށް' : 'Submit Another Application'}
          </Button>
        </div>
      </GlassCard>
    );
  }

  return (
    <GlassCard variant="solid" className="p-4 sm:p-8">
      <form onSubmit={handleSubmit} noValidate className="space-y-4 sm:space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 sm:pb-4 border-b border-slate-900/10 dark:border-white/10">
          <div>
            <h3 className="text-base sm:text-xl font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'dv' ? 'ޓީމާ ގުޅުމަށް އެދޭ ފޯމު' : 'Community Contributor Application Form'}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              {lang === 'dv'
                ? 'ލޮގިން ވާކަށް ނުޖެހޭނެ. ހުރިހާ ތަރި (*) ޖެހި ބައިތައް ފުރުއްވާށެވެ.'
                : 'No account or login required. Fields marked with * are required.'}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-300">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            {lang === 'dv' ? 'ދަރުމަވެރި މަސައްކަތް' : 'Voluntary Initiative'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-5">
          <div className="space-y-1.5">
            <label
              htmlFor={`${formId}-fullName`}
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Full Name <span className="text-rose-500">*</span>
            </label>
            <FieldInput
              id={`${formId}-fullName`}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your full name"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={`${formId}-contactNumber`}
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Contact Number / WhatsApp <span className="text-rose-500">*</span>
            </label>
            <FieldInput
              id={`${formId}-contactNumber`}
              type="tel"
              value={contactNumber}
              onChange={(e) => setContactNumber(e.target.value)}
              placeholder="+960 7XXXXXX"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={`${formId}-email`}
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Email <span className="font-normal text-slate-500">(optional)</span>
            </label>
            <FieldInput
              id={`${formId}-email`}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Currently Living in Goidhoo? <span className="text-rose-500">*</span>
            </span>
            <div className="flex items-center gap-3 pt-1">
              {[
                { label: 'Yes', value: true },
                { label: 'No', value: false },
              ].map((choice) => {
                const selected = livingInGoidhoo === choice.value;
                return (
                  <label
                    key={choice.label}
                    className={`flex-1 min-h-[44px] px-4 py-2 rounded-xl border text-sm font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                      selected
                        ? 'border-teal-500 bg-teal-500/12 text-teal-800 dark:text-teal-200'
                        : 'border-slate-900/15 dark:border-white/15 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`${formId}-living`}
                      checked={selected}
                      onChange={() => setLivingInGoidhoo(choice.value)}
                      className="accent-teal-600"
                    />
                    <span>{choice.label}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        {/* Area(s) of Interest */}
        <fieldset className="space-y-2.5">
          <legend className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Area(s) of Interest <span className="text-rose-500">*</span>
            <span className="ms-2 font-normal text-slate-500">
              Select all that apply ({areasOfInterest.length} selected)
            </span>
          </legend>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-2.5">
            {JOIN_AREAS_OF_INTEREST.map((area) => {
              const checked = areasOfInterest.includes(area);
              return (
                <label
                  key={area}
                  className={`min-h-[40px] sm:min-h-[42px] px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl border text-[11.5px] sm:text-sm leading-tight flex items-center gap-2 sm:gap-2.5 cursor-pointer transition-colors ${
                    checked
                      ? 'border-teal-500 bg-teal-500/12 text-slate-900 dark:text-white font-medium'
                      : 'border-slate-900/12 dark:border-white/12 text-slate-700 dark:text-slate-300 hover:border-teal-500/40'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleArea(area)}
                    className="accent-teal-600 shrink-0"
                  />
                  <span>{area}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-5">
          <div className="space-y-1.5">
            <label
              htmlFor={`${formId}-reason`}
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Why do you want to join Visit Shaviyani Goidhoo?{' '}
              <span className="text-rose-500">*</span>
            </label>
            <FieldTextarea
              id={`${formId}-reason`}
              rows={3}
              className="min-h-[84px] sm:min-h-[112px]"
              value={reasonToJoin}
              onChange={(e) => setReasonToJoin(e.target.value)}
              placeholder="Share what motivates you to contribute to Shaviyani Goidhoo..."
              required
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={`${formId}-skills`}
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Tell us about your skills or experience{' '}
              <span className="text-rose-500">*</span>
            </label>
            <FieldTextarea
              id={`${formId}-skills`}
              rows={3}
              className="min-h-[84px] sm:min-h-[112px]"
              value={skillsExperience}
              onChange={(e) => setSkillsExperience(e.target.value)}
              placeholder="Describe relevant writing, photography, video, design, outreach, or digital skills..."
              required
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={`${formId}-availability`}
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Availability <span className="font-normal text-slate-500">(optional)</span>
            </label>
            <FieldInput
              id={`${formId}-availability`}
              value={availability}
              onChange={(e) => setAvailability(e.target.value)}
              placeholder="e.g. Weekends, evenings, or flexible hours"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={`${formId}-portfolio`}
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Portfolio or Social Profile Link{' '}
              <span className="font-normal text-slate-500">(optional)</span>
            </label>
            <FieldInput
              id={`${formId}-portfolio`}
              type="url"
              value={portfolioUrl}
              onChange={(e) => setPortfolioUrl(e.target.value)}
              placeholder="https://instagram.com/yourhandle"
            />
          </div>
        </div>

        {/* Voluntary Understanding & Accuracy Confirmations */}
        <div className="space-y-3 pt-2 border-t border-slate-900/10 dark:border-white/10">
          <label className="flex items-start gap-3 text-xs sm:text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={acceptedVoluntaryTerms}
              onChange={(e) => setAcceptedVoluntaryTerms(e.target.checked)}
              className="mt-1 accent-teal-600 shrink-0"
              required
            />
            <span>
              {JOIN_VOLUNTARY_TERMS_LABEL} <span className="text-rose-500">*</span>
            </span>
          </label>

          <label className="flex items-start gap-3 text-xs sm:text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmedAccuracy}
              onChange={(e) => setConfirmedAccuracy(e.target.checked)}
              className="mt-1 accent-teal-600 shrink-0"
              required
            />
            <span>
              {JOIN_ACCURACY_LABEL} <span className="text-rose-500">*</span>
            </span>
          </label>
        </div>

        {status === 'error' && errors.length > 0 && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 space-y-1 text-xs sm:text-sm text-rose-700 dark:text-rose-300"
          >
            {errors.map((err) => (
              <p key={err}>{err}</p>
            ))}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {lang === 'dv'
              ? 'ތިޔަ ހުށަހަޅުއްވާ މަޢުލޫމާތު ބަލާނީ ހަމައެކަނި ޕްލެޓްފޯމްގެ އިސްވެރިންނެވެ.'
              : 'Your details are reviewed privately by Visit Shaviyani Goidhoo platform administrators.'}
          </p>
          <Button type="submit" size="md" disabled={status === 'submitting'}>
            <Send className="w-4 h-4" />
            {status === 'submitting'
              ? lang === 'dv'
                ? 'ފޮނުވަނީ...'
                : 'Submitting Application...'
              : lang === 'dv'
                ? 'ފޯމު ހުށަހަޅާ'
                : 'Submit Application'}
          </Button>
        </div>
      </form>
    </GlassCard>
  );
}
