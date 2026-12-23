"use client";

import { useImageCrop, LOGO_CROP, LOGO_HINT } from "@/components/ImageCropDialog";
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { trackSignUp } from "@/lib/ga";
import { supabase } from '@/lib/supabaseClient';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { getStoredLanguage, type Language } from '@/lib/language';
import { resolveSignupFormLang } from '@/lib/signupFormLang';
import { prepareImageForStorage } from '@/lib/prepareImageForStorage';
import { formatCategoryLabels, formatStoredCategories } from '@/lib/categories';
import CategoryCheckboxList from '@/components/CategoryCheckboxList';
import { clearLoggedOutMark } from '@/lib/authSession';
import { BRAND_BIO_MAX, normalizeBrandBio } from '@/lib/brandProfile';
import { findContactInfo } from '@/lib/contactFilter';

type Lang = "el" | "en";

const BIO_CONTACT_BLOCKED = {
  el: "Για την ασφάλειά σας δεν επιτρέπονται links, email ή τηλέφωνα στο bio.",
  en: "For your safety, links, emails and phone numbers aren't allowed in the bio.",
} as const;

const t = {
  el: {
    headerTitle: "Εγγραφή Επιχείρησης",
    headerDesc: "Δημιούργησε λογαριασμό για να συνεργαστείς με influencers",
    step1: "Βασικά Στοιχεία",
    step2: "Προφίλ & Κατηγορίες",
    brandNameLabel: "Όνομα Επιχείρησης",
    brandNamePlace: "π.χ. Acme Corporation",
    contactPersonLabel: "Επικοινωνία (Προαιρετικό)",
    contactPersonPlace: "π.χ. Γιάννης Παπαδόπουλος",
    emailLabel: "Email",
    emailPlace: "epixeirisi@example.com",
    passwordLabel: "Κωδικός (τουλάχιστον 6 χαρακτήρες)",
    passwordShow: "Εμφάνιση",
    passwordHide: "Απόκρυψη",
    afmLabel: "ΑΦΜ (προαιρετικό – μπορείτε να το προσθέσετε αργότερα)",
    afmPlace: "123456789",
    logoLabel: "Λογότυπο (Προαιρετικό)",
    logoUpload: "Ανέβασμα Λογοτύπου",
    logoRemove: "Αφαίρεση",
    websiteLabel: "Ιστοσελίδα (Προαιρετικό)",
    websitePlace: "example.com ή www.example.com",
    bioLabel: "Λίγα λόγια για την επιχείρηση / το brand σας",
    bioPlace: "Πείτε ποιοι είστε και τι ψάχνετε… (προαιρετικό)",
    bioHint: "Έως 600 χαρακτήρες. Χωρίς τηλέφωνα, email ή links.",
    categoryLabel: "Κατηγορίες *",
    categoryDesc: "Επιλέξτε μία ή περισσότερες κατηγορίες",
    next: "Επόμενο →",
    submit: "Δημιουργία Λογαριασμού",
    loading: "Δημιουργία...",
    checking: "Έλεγχος...",
    successTitle: "Καλώς ήρθατε!",
    successDesc: "Ο λογαριασμός σας δημιουργήθηκε. Μπορείτε να συνδεθείτε τώρα.",
    close: "Σύνδεση",
    back: "← Πίσω",
    error_required: "Παρακαλώ συμπληρώστε όλα τα απαραίτητα πεδία",
    error_category: "Παρακαλώ επιλέξτε τουλάχιστον μία κατηγορία.",
    error_email_exists: "Αυτό το email χρησιμοποιείται ήδη",
    error_afm_invalid: "Το ΑΦΜ πρέπει να έχει 9 ψηφία",
    error_logo_size: "Το αρχείο είναι πολύ μεγάλο. Μέγιστο μέγεθος: 2MB",
    error_bio_too_long: `Το bio μπορεί να έχει έως ${BRAND_BIO_MAX} χαρακτήρες.`,
    error_signup: "Σφάλμα κατά την εγγραφή",
    haveAccount: "Έχετε ήδη λογαριασμό; ",
    signIn: "Συνδεθείτε",
    logoHint: "PNG, JPG ή SVG (max. 2MB)",
  },
  en: {
    headerTitle: "Company Registration",
    headerDesc: "Create an account to collaborate with influencers",
    step1: "Basic Info",
    step2: "Profile & Categories",
    brandNameLabel: "Company Name",
    brandNamePlace: "e.g. Acme Corporation",
    contactPersonLabel: "Contact Person (Optional)",
    contactPersonPlace: "e.g. John Doe",
    emailLabel: "Email",
    emailPlace: "company@example.com",
    passwordLabel: "Password (min 6 characters)",
    passwordShow: "Show",
    passwordHide: "Hide",
    afmLabel: "Tax ID (optional – add later in dashboard)",
    afmPlace: "123456789",
    logoLabel: "Logo (Optional)",
    logoUpload: "Upload Logo",
    logoRemove: "Remove",
    websiteLabel: "Website (Optional)",
    websitePlace: "example.com or www.example.com",
    bioLabel: "A few words about your business / brand",
    bioPlace: "Tell creators who you are and what you look for… (optional)",
    bioHint: "Up to 600 characters. No phones, emails, or links.",
    categoryLabel: "Categories *",
    categoryDesc: "Select one or more categories",
    next: "Next →",
    submit: "Create Account",
    loading: "Creating...",
    checking: "Checking...",
    successTitle: "Welcome!",
    successDesc: "Your account has been created. You can log in now.",
    close: "Sign In",
    back: "← Back",
    error_required: "Please fill in all required fields",
    error_category: "Please select at least one category.",
    error_email_exists: "This email is already in use",
    error_afm_invalid: "Tax ID must have 9 digits",
    error_logo_size: "File is too large. Maximum size: 2MB",
    error_bio_too_long: `Bio can be at most ${BRAND_BIO_MAX} characters.`,
    error_signup: "Error during registration",
    haveAccount: "Already have an account? ",
    signIn: "Sign In",
    logoHint: "PNG, JPG or SVG (max. 2MB)",
  }
};

const inputClass = "w-full px-3.5 py-3 !bg-white !text-slate-900 border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 outline-none transition-colors placeholder:text-slate-400";
const labelClass = "mb-1.5 block text-sm font-medium text-slate-800";

export default function BrandSignupForm({
  embedded = false,
  lang: langProp,
}: {
  embedded?: boolean;
  /** Page language. /en passes "en"; a header toggle updates this. */
  lang?: Lang;
}) {
  const logoCrop = useImageCrop();
  const pathname = usePathname();
  const [storedLang, setStoredLang] = useState<Language>("el");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [success, setSuccess] = useState(false);
  const signUpTracked = useRef(false);
  const [step, setStep] = useState(1);
  
  const router = useRouter();

  useEffect(() => {
    setStoredLang(getStoredLanguage());
  }, []);
  const lang = resolveSignupFormLang(langProp, pathname, storedLang);
  const txt = t[lang];

  useEffect(() => {
    if (!success || signUpTracked.current) return;
    signUpTracked.current = true;
    trackSignUp("brand", "email");
  }, [success]);

  const [brandName, setBrandName] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [afm, setAfm] = useState("");
  const [website, setWebsite] = useState("");
  const [bio, setBio] = useState("");
  const [categories, setCategories] = useState<string[]>([]);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);

  const [redirectUrl, setRedirectUrl] = useState<string | null>(null);
  
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const emailParam = params.get('email');
      const redirectParam = params.get('redirect');
      
      if (emailParam) {
        setEmail(emailParam);
      }
      
      if (redirectParam) {
        setRedirectUrl(redirectParam);
      }
    }
  }, []);

  const handleStep1Next = () => {
    setMessage("");
    if (!brandName.trim() || !email.trim() || !password.trim() || password.length < 6) {
      setMessage(txt.error_required);
      return;
    }
    setStep(2);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setMessage("");
    setLoading(true);

    try {
      const storedCategories = formatStoredCategories(categories);
      if (!brandName.trim() || !email.trim() || !password.trim() || password.length < 6) {
        setMessage(txt.error_required);
        setStep(1);
        setLoading(false);
        return;
      }
      if (!storedCategories) {
        setMessage(txt.error_category);
        setLoading(false);
        return;
      }

      let normalizedBio: string | null = null;
      try {
        normalizedBio = normalizeBrandBio(bio);
      } catch {
        setMessage(txt.error_bio_too_long);
        setLoading(false);
        return;
      }
      if (normalizedBio && findContactInfo(normalizedBio)) {
        setMessage(BIO_CONTACT_BLOCKED[lang]);
        setLoading(false);
        return;
      }

      const afmClean = afm.replace(/\D/g, '');
      if (afmClean.length > 0 && afmClean.length !== 9) {
        setMessage(txt.error_afm_invalid);
        setLoading(false);
        return;
      }

      const checkRes = await fetch('/api/check-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.toLowerCase().trim() }),
      });
      const checkBody = await checkRes.json().catch(() => ({}));

      if (checkRes.ok && checkBody.exists) {
        setMessage(txt.error_email_exists);
        setStep(1);
        setLoading(false);
        return;
      }

      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: email.toLowerCase().trim(),
        password: password,
      });

      if (authError) throw authError;

      if (!authData.user) {
        throw new Error('User creation failed');
      }

      let logoUrl = null;
      if (logoFile) {
        try {
          const preparedLogo = await prepareImageForStorage(logoFile, { maxSide: 640 });
          const safeTail = preparedLogo.name.replace(/[^a-zA-Z0-9._-]/g, '_');
          const fileName = `brand-${authData.user.id}-${Date.now()}-${safeTail}`;
          const filePath = fileName;

          const { error: uploadError } = await supabase.storage
            .from('avatars')
            .upload(filePath, preparedLogo, {
              cacheControl: '31536000',
              upsert: false
            });

          if (uploadError) throw uploadError;

          const { data: { publicUrl } } = supabase.storage
            .from('avatars')
            .getPublicUrl(filePath);

          logoUrl = publicUrl;
        } catch (uploadErr: any) {
          console.error('Logo upload error:', uploadErr);
        }
      }

      const { data: { session }, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.toLowerCase().trim(),
        password: password,
      });

      if (signInError) {
        console.error('Auto-login error:', signInError);
      } else {
        clearLoggedOutMark();
      }

      const accessToken = session?.access_token || authData.session?.access_token;
      if (!accessToken) {
        throw new Error(txt.error_signup);
      }

      const registerRes = await fetch('/api/brand/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          lang,
          brand_name: brandName.trim(),
          contact_person: contactPerson.trim() || null,
          afm: afmClean || null,
          website: website.trim() || null,
          industry: storedCategories,
          logo_url: logoUrl,
          bio: normalizedBio,
        }),
      });
      const registerBody = await registerRes.json().catch(() => ({}));
      if (!registerRes.ok) {
        throw new Error(
          typeof registerBody.error === 'string' && registerBody.error
            ? registerBody.error
            : txt.error_signup
        );
      }

      await fetch('/api/proposals/claim', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      }).catch(() => {});

      setSuccess(true);

      try {
        await fetch('/api/emails', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'signup_brand_admin',
            email: email.toLowerCase().trim(),
            name: brandName.trim(),
            industry: formatCategoryLabels(storedCategories, 'el') || storedCategories,
          }),
        });
      } catch (e) {
        console.error('Admin notification email error:', e);
      }
      
      setTimeout(() => {
        if (redirectUrl) {
          router.push(redirectUrl);
        } else {
          router.push('/brand/dashboard');
        }
      }, 2000);
    } catch (err: any) {
      console.error('Signup error:', err);
      setMessage(err.message || txt.error_signup);
    } finally {
      setLoading(false);
    }
  };

  const ProgressSteps = () => (
    <ol className="mb-5 flex items-center gap-3 sm:mb-8" aria-label={txt.headerTitle}>
      {[1, 2].map((s) => (
        <li key={s} className="flex flex-1 items-center gap-3">
          <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${step >= s ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`}>
            {step > s ? "✓" : s}
          </span>
          {s < 2 ? <span className={`h-px flex-1 ${step > s ? "bg-slate-900" : "bg-slate-200"}`} /> : null}
        </li>
      ))}
    </ol>
  );

  const shellClass = embedded
    ? "mx-auto flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white max-sm:h-full max-sm:max-h-none max-sm:rounded-none max-sm:border-0"
    : "mx-auto flex w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white";

  if (success) {
    return (
      <div className={shellClass}>
        <div className="p-6 sm:p-8 text-center">
          <div className="w-24 h-24 bg-gradient-to-br from-green-100 to-emerald-100 text-green-600 rounded-full flex items-center justify-center text-5xl mx-auto mb-6 shadow-lg shadow-green-500/20">✓</div>
          <h2 className="text-3xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent mb-4">{txt.successTitle}</h2>
          <p className="text-slate-600 max-w-md mx-auto mb-10 text-lg leading-relaxed">{txt.successDesc}</p>
          <Link
            href="/login"
            className="inline-flex px-8 py-4 bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white font-bold rounded-xl shadow-lg shadow-blue-500/30 transition-all"
          >
            {txt.close}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className={shellClass}>
      <div className="shrink-0 border-b border-slate-200 px-5 py-3 sm:px-8 sm:py-5">
        <h3 className="text-base font-semibold text-slate-900 sm:text-xl max-sm:!text-base max-sm:!leading-snug">{txt.headerTitle}</h3>
        <p className="mt-1 text-xs leading-snug text-slate-600 sm:text-sm max-sm:!text-xs sm:leading-relaxed">{txt.headerDesc}</p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto bg-white px-5 py-6 sm:px-8 max-sm:py-4">
        {!embedded && (
          <button
            type="button"
            onClick={() => router.back()}
            className="text-sm text-slate-600 hover:text-slate-900 font-medium mb-4"
          >
            {txt.back}
          </button>
        )}

        <ProgressSteps />

        {step === 1 && (
          <div className="space-y-6">
            <h2 className="text-sm font-semibold text-slate-900 sm:text-lg max-sm:!text-base max-sm:!leading-snug">{txt.step1}</h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>{txt.brandNameLabel} *</label>
                <input
                  type="text"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  placeholder={txt.brandNamePlace}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>{txt.contactPersonLabel}</label>
                <input
                  type="text"
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  placeholder={txt.contactPersonPlace}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>{txt.emailLabel} *</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={txt.emailPlace}
                  className={inputClass}
                />
              </div>
              <div className="relative">
                <label className={labelClass}>{txt.passwordLabel} *</label>
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className={inputClass}
                  minLength={6}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 bottom-2 text-sm text-blue-600 hover:text-blue-800 font-medium"
                >
                  {showPassword ? txt.passwordHide : txt.passwordShow}
                </button>
              </div>
            </div>

            {message && <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-center text-sm font-medium text-red-700">{message}</p>}

            <div className="mt-8 pt-6 border-t border-slate-200 max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:-mx-5 max-sm:-mb-4 max-sm:mt-6 max-sm:bg-white max-sm:px-5 max-sm:pb-3 max-sm:pt-3">
              <button
                type="button"
                onClick={handleStep1Next}
                className="w-full bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white font-bold py-3.5 rounded-xl transition-all shadow-lg shadow-blue-500/30 hover:shadow-xl"
              >
                {txt.next}
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <form onSubmit={handleSubmit} className="space-y-6">
            <h2 className="text-sm font-semibold text-slate-900 sm:text-lg max-sm:!text-base max-sm:!leading-snug">{txt.step2}</h2>

            <CategoryCheckboxList
              lang={lang}
              selected={categories}
              onChange={setCategories}
              label={txt.categoryLabel}
              description={txt.categoryDesc}
            />

            <div>
              <label className={labelClass}>{txt.websiteLabel}</label>
              <input
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder={txt.websitePlace}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>{txt.bioLabel}</label>
              <textarea
                value={bio}
                onChange={(e) => {
                  setBio(e.target.value.slice(0, BRAND_BIO_MAX));
                  setMessage("");
                }}
                rows={4}
                maxLength={BRAND_BIO_MAX}
                placeholder={txt.bioPlace}
                className={`${inputClass} resize-y`}
              />
              <p className="text-xs text-slate-500 mt-1">
                {txt.bioHint} ({bio.length}/{BRAND_BIO_MAX})
              </p>
            </div>

            <div>
              <label className={labelClass}>{txt.afmLabel}</label>
              <input
                type="text"
                value={afm}
                onChange={(e) => {
                  const value = e.target.value.replace(/\D/g, '').slice(0, 9);
                  setAfm(value);
                }}
                placeholder={txt.afmPlace}
                className={inputClass}
                maxLength={9}
              />
            </div>

            <div>
              <label className={labelClass}>{txt.logoLabel}</label>
              {logoPreview ? (
                <div className="flex items-center gap-4 p-4 bg-gray-50 rounded-xl border border-dashed border-gray-300">
                  <div className="relative w-20 h-20 rounded-xl overflow-hidden border border-gray-200 bg-white">
                    <Image src={logoPreview} alt="Logo preview" fill className="object-cover" />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setLogoFile(null);
                      setLogoPreview(null);
                    }}
                    className="text-sm text-red-600 hover:text-red-700 font-semibold"
                  >
                    {txt.logoRemove}
                  </button>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center w-full min-h-32 border-2 border-slate-300 border-dashed rounded-xl cursor-pointer hover:bg-slate-50 transition-colors p-4">
                  <svg className="w-8 h-8 mb-2 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                  </svg>
                  <p className="mb-1 text-sm font-semibold text-slate-600">{txt.logoUpload}</p>
                  <p className="text-xs text-slate-400">{txt.logoHint}</p>
                  <p className="text-xs text-slate-400">{LOGO_HINT}</p>
                  {logoCrop.dialog}
                  <input
                    type="file"
                    className="hidden"
                    accept="image/*"
                    onChange={async (e) => {
                      const picked = e.target.files?.[0];
                      e.target.value = "";
                      const file = picked ? await logoCrop.cropFile(picked, LOGO_CROP) : null;
                      if (file) {
                        if (file.size > 2 * 1024 * 1024) {
                          setMessage(txt.error_logo_size);
                          return;
                        }
                        setMessage("");
                        setLogoFile(file);
                        const reader = new FileReader();
                        reader.onloadend = () => {
                          setLogoPreview(reader.result as string);
                        };
                        reader.readAsDataURL(file);
                      }
                    }}
                  />
                </label>
              )}
            </div>

            {message && <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-center text-sm font-medium text-red-700">{message}</p>}

            <div className="mt-8 pt-6 border-t border-slate-200 max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:-mx-5 max-sm:-mb-4 max-sm:mt-6 max-sm:bg-white max-sm:px-5 max-sm:pb-3 max-sm:pt-3 flex flex-col-reverse sm:flex-row gap-3 sm:gap-4">
              <button
                type="button"
                onClick={() => { setStep(1); setMessage(""); }}
                className="px-6 py-3 bg-white border-2 border-slate-200 text-slate-700 font-semibold rounded-xl hover:bg-slate-50 transition-all"
              >
                {txt.back}
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex-1 bg-gradient-to-r from-slate-900 to-slate-800 hover:from-slate-800 hover:to-slate-900 text-white font-bold py-3.5 rounded-xl shadow-lg shadow-slate-900/30 hover:shadow-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? txt.loading : txt.submit}
              </button>
            </div>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-slate-600">
          {txt.haveAccount}
          <a href="/login" className="text-blue-600 hover:text-blue-700 font-medium">
            {txt.signIn}
          </a>
        </p>
      </div>
    </div>
  );
}
