import type { SupportedLanguage } from "./i18n";

export interface LegalSection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  callout?: {
    type: "info" | "review";
    title: string;
    body: string;
  };
}

export interface LegalDocumentContent {
  badge: string;
  title: string;
  subtitle: string;
  effectiveDateLabel: string;
  effectiveDateValue: string;
  tocTitle: string;
  reviewBannerTitle: string;
  reviewBannerBody: string;
  reviewItemsTitle: string;
  reviewItems: string[];
  sections: LegalSection[];
  crossLinkHref: string;
  crossLinkLabel: string;
  supportLinkLabel: string;
  backHomeLabel: string;
}

export type LocalizedLegalDocument = Record<SupportedLanguage, LegalDocumentContent>;

export const TERMS_DOCUMENT: LocalizedLegalDocument = {
  en: {
    badge: "KINKEEP LEGAL",
    title: "Terms of Service",
    subtitle:
      "Clear rules governing accounts, private family workspaces, genealogy records, events, QR guest uploads, subscriptions, and payments on KinKeep.",
    effectiveDateLabel: "Document Status & Last Updated:",
    effectiveDateValue: "Pre-Launch Draft · December 2026 (Pending Legal Sign-Off)",
    tocTitle: "On This Page",
    reviewBannerTitle: "Pre-Launch Legal & Business Confirmation Notice",
    reviewBannerBody:
      "This document accurately reflects how KinKeep works today in code. Items marked [Legal Review Needed] represent legal entity, jurisdiction, or commercial policy choices that must be confirmed by KinKeep founders or legal counsel prior to public launch.",
    reviewItemsTitle: "Details Flagged for Confirmation Before Public Launch",
    reviewItems: [
      "[Legal Review Needed] Official registered business/legal entity name, registration number, and physical mailing address.",
      "[Legal Review Needed] Governing law jurisdiction and dispute resolution forum (e.g., Federal Democratic Republic of Ethiopia courts or arbitration).",
      "[Legal Review Needed] Minimum age for independent account registration (e.g., 13, 16, or 18) and parental consent process for minors.",
      "[Legal Review Needed] Official legal & abuse contact email address (to replace support ticket reference).",
      "[Legal Review Needed] Paid subscription refund, cooling-off, and chargeback terms for ETB (Chapa/Telebirr/Bank Transfer) and USD (Stripe) payments.",
    ],
    crossLinkHref: "/privacy",
    crossLinkLabel: "Read Privacy Policy",
    supportLinkLabel: "Contact Support (/support)",
    backHomeLabel: "Return to Home",
    sections: [
      {
        id: "acceptance",
        heading: "1. Acceptance of These Terms & Eligibility",
        paragraphs: [
          "By registering for an account, signing in with email or Google OAuth, accepting a family workspace invitation, or accessing KinKeep, you agree to be bound by these Terms of Service and our Privacy Policy.",
          "You must provide truthful account information (such as your full name and an email address you control) and verify your email via one-time verification code (OTP) or link before using protected platform features, unless authenticating through verified Google Sign-In.",
        ],
        callout: {
          type: "review",
          title: "[Legal Review Needed] Contracting Entity & Age Threshold",
          body: "Confirm the legal operator name, governing country/city, and minimum eligible user age before publishing publicly.",
        },
      },
      {
        id: "accounts-security",
        heading: "2. Accounts, Authentication & Session Security",
        paragraphs: [
          "You are responsible for safeguarding your login credentials, email OTP verification codes, password reset links, and personal workspace invitation tokens. KinKeep hashes passwords using Argon2 (with PBKDF2 fallback) and authenticates active sessions via JSON Web Tokens (JWT) and session records.",
          "Through your Account Profile (/profile), you can view active device sessions and revoke individual sessions or sign out other devices at any time. Platform administrators may suspend or deactivate accounts that violate these Terms or pose a security risk.",
        ],
      },
      {
        id: "workspaces-roles",
        heading: "3. Multi-Tenant Family Workspaces, Roles & Succession",
        paragraphs: [
          "KinKeep organizes family data inside isolated Family Workspaces identified by a workspace slug and controlled by membership and role-based permissions:",
        ],
        bullets: [
          "Family Owner & Legacy Steward: Holds top-level authority over workspace lifecycle, billing & subscriptions, role administration, succession nominations, archival, and permanent workspace deletion.",
          "Admin: Manages invitations, member roles, guest upload moderation, tree change approvals, and workspace settings (within limits reserved to Owners/Stewards).",
          "Editor: Adds or updates genealogy profiles, relationships, stories, and events.",
          "Contributor / Reviewer: Contributes memories, stories, or reviews proposed additions depending on workspace settings.",
          "Member / Viewer: Views authorized tree profiles, stories, events, and approved memories.",
          "Generational Continuity & Legacy Succession: Current stewards may nominate a successor and submit succession verification requests so stewardship can transition cleanly without losing family records or billing continuity.",
        ],
      },
      {
        id: "content-ownership",
        heading: "4. Your Family Content, Ownership & License to Operate",
        paragraphs: [
          "You and your designated Family Workspace retain ownership of all photographs, videos, voice recordings, documents, oral histories, stories, timeline milestones, and genealogical entries you upload or create on KinKeep.",
          "To operate the service, you grant KinKeep a limited, non-exclusive, revocable license to host, store, process, transcode/thumbnail (where applicable), back up, export (.ZIP archive), and display that content strictly within your authorized Family Workspace and invited attendees (such as an event guest upload screen you explicitly enable).",
          "You confirm that you have the necessary rights or permission from living family members or copyright holders before uploading third-party media or recording personal biographies.",
        ],
      },
      {
        id: "events-qr",
        heading: "5. Family Events, Venue Search & QR Guest Upload Portals",
        paragraphs: [
          "Event creators and workspace administrators can create family events displaying Gregorian and Ethiopian calendar dates, upload event cover images, manage RSVPs and guestbooks, and search venue addresses using OpenStreetMap Nominatim.",
          "When you enable an Event QR Code, KinKeep generates a scannable link (/events/upload/<guestToken>) allowing external guests with that link or QR code to submit event photos or videos without creating an account.",
        ],
        bullets: [
          "Guest Scope Isolation: External QR guests can upload media only to that specific event and cannot browse your family tree, private stories, or existing Memory Vault.",
          "Moderation Controls: When host moderation is enabled on an event, guest submissions wait in a Moderation Queue until approved by an authorized Owner, Admin, or Moderator before appearing in the Memory Vault or Event Stream.",
          "Organizer Responsibility: Event hosts are responsible for sharing QR cards appropriately with intended guests and moderating submitted content.",
        ],
      },
      {
        id: "memories-trash",
        heading: "6. Memory Vault, Quotas, Trash & Archive Exports",
        paragraphs: [
          "Each Family Workspace receives storage quota and member capacity based on its active subscription plan. If a workspace exceeds its plan quota, new uploads may be restricted until storage is freed or the plan is upgraded.",
          "Deleted memories are moved to Archive Trash first, where authorized Owners or Admins can restore them or permanently purge them.",
        ],
        callout: {
          type: "info",
          title: "Implementation Note on Trash Retention & Exports",
          body: "Authorized billing/workspace admins can export workspace records as a ZIP archive from Billing/Export. In the current codebase, Trash items display a 30-day recovery notice and are permanently purged manually by Owners or Admins (automated scheduled auto-purge is not yet scheduled in background jobs).",
        },
      },
      {
        id: "subscriptions-payments",
        heading: "7. Subscriptions, Pricing Tiers & Chapa / Payment Processing",
        paragraphs: [
          "KinKeep offers tiered subscription plans priced in Ethiopian Birr (ETB) and/or US Dollars (USD) on monthly or annual billing intervals. Paid upgrades become active once verified server-side.",
        ],
        bullets: [
          "Chapa & Online Gateways: Online ETB payments are processed via Chapa (supporting CBEBirr, Telebirr via Chapa, Awash, Amole, and cards) on Chapa's external hosted checkout page. Telebirr direct H5 and Stripe (USD) adapters are also supported in the platform.",
          "Sandbox vs. Live Processing: In development or staging environments where PAYMENT_SANDBOX_MODE=True or test keys (CHASECK_TEST-...) are active, no real money is charged. Live charges occur only in production with live gateway credentials.",
          "Manual Bank Transfers: Workspaces may submit a local bank transfer reference (e.g., CBE, Dashen Bank, Awash Bank) for manual verification and reconciliation by a Platform Super Admin.",
          "No Raw Card/PIN Storage: You enter payment credentials directly on the payment provider's interface. KinKeep stores only transaction references, plan metadata, verification status, and generated PDF invoices/receipts.",
          "Renewal & Cancellation: Canceling a subscription turns off renewal at the end of the current billing period while preserving your existing archive data; you will not lose uploaded memories upon cancellation, though quotas may revert to free-tier limits.",
        ],
        callout: {
          type: "review",
          title: "[Legal Review Needed] Refunds & Tax / VAT Policy",
          body: "Define your exact refund eligibility window, prorated upgrade rules, and Ethiopian VAT / receipt numbering requirements prior to taking live production payments.",
        },
      },
      {
        id: "acceptable-use",
        heading: "8. Acceptable Use & Prohibited Conduct",
        paragraphs: [
          "You agree not to misuse KinKeep or harm other families using the platform. Prohibited activities include:",
        ],
        bullets: [
          "Uploading unlawful, non-consensual intimate, defamatory, harassing, hateful, or copyright-infringing material.",
          "Uploading malware, attempting to bypass authentication, probing cross-workspace isolation, or abusing guest QR upload endpoints.",
          "Creating fraudulent accounts, impersonating family members, falsifying bank transfer references, or interfering with platform availability.",
          "Automated scraping or unauthorized bulk harvesting of user or family data.",
        ],
      },
      {
        id: "termination-availability",
        heading: "9. Suspension, Workspace Deletion & Service Availability",
        paragraphs: [
          "A Family Owner may archive or permanently delete their Family Workspace in Family Settings. Platform Super Admins may temporarily enable Maintenance Mode (/maintenance) during updates or suspend accounts/workspaces that breach these Terms.",
          "KinKeep is provided on an 'as-is' and 'as-available' basis during pre-launch and staging phases. Always maintain personal backups of irreplaceable family originals using the archive export tools or local copies.",
        ],
      },
      {
        id: "contact-changes",
        heading: "10. Updates & How to Reach Us",
        paragraphs: [
          "We may update these Terms of Service when platform capabilities or legal requirements change, updating the effective date above.",
          "Questions about these Terms, workspace disputes, or compliance requests can be submitted anytime through the KinKeep Support Center (/support).",
        ],
        callout: {
          type: "review",
          title: "[Legal Review Needed] Official Legal Email & Notice Period",
          body: "Add a dedicated legal contact email (e.g., legal@...) and specify advance notice days for material changes.",
        },
      },
    ],
  },
  am: {
    badge: "የKINKEEP ህጋዊ ውል",
    title: "የአገልግሎት ውል (Terms of Service)",
    subtitle:
      "የKinKeep መለያዎችን፣ የግል የቤተሰብ ስፍራዎችን፣ የዘር ሐረግ መረጃዎችን፣ ዝግጅቶችን፣ የQR እንግዳ ስቀላዎችን፣ የደንበኝነት ምዝገባዎችን እና ክፍያዎችን የሚመሩ ደንቦች።",
    effectiveDateLabel: "የሰነድ ሁኔታ እና የመጨረሻ ማሻሻያ፡",
    effectiveDateValue: "ከመለቀቁ በፊት የተዘጋጀ · ታህሳስ 2026 (ህጋዊ ማረጋገጫ የሚጠብቅ)",
    tocTitle: "በዚህ ገጽ ውስጥ",
    reviewBannerTitle: "ከይፋዊ መለቀቅ በፊት የህግ እና የንግድ ማረጋገጫ ማስታወሻ",
    reviewBannerBody:
      "ይህ ሰነድ KinKeep አሁን በኮድ ውስጥ እንዴት እንደሚሰራ በትክክል ይገልጻል። [ህጋዊ ማረጋገጫ ያስፈልጋል] የተባሉ ነጥቦች መድረኩ በይፋ ከመከፈቱ በፊት በመስራቾች ወይም በህግ አማካሪ መረጋገጥ አለባቸው።",
    reviewItemsTitle: "ከመለቀቁ በፊት መረጋገጥ ያለባቸው ነጥቦች",
    reviewItems: [
      "[ህጋዊ ማረጋገጫ ያስፈልጋል] ይፋዊ የተመዘገበ የድርጅት ስም፣ የንግድ ምዝገባ ቁጥር እና አድራሻ።",
      "[ህጋዊ ማረጋገጫ ያስፈልጋል] ተፈጻሚ የሚሆን የሀገር ህግ እና የክርክር መፍቻ ስርዓት (ለምሳሌ የኢትዮጵያ ፌዴራላዊ ዲሞክራሲያዊ ሪፐብሊክ ፍርድ ቤቶች)።",
      "[ህጋዊ ማረጋገጫ ያስፈልጋል] መለያ ለመክፈት የሚፈቀድ ዝቅተኛ ዕድሜ (ለምሳሌ 13፣ 16 ወይም 18 ዓመት) እና የወላጅ ፈቃድ።",
      "[ህጋዊ ማረጋገጫ ያስፈልጋል] ይፋዊ የህግ እና የቅሬታ መቀበያ ኢሜይል አድራሻ።",
      "[ህጋዊ ማረጋገጫ ያስፈልጋል] ለETB (Chapa/Telebirr/ባንክ ዝውውር) እና USD (Stripe) ክፍያዎች የገንዘብ ተመላሽ (Refund) ደንብ።",
    ],
    crossLinkHref: "/privacy",
    crossLinkLabel: "የግላዊነት ፖሊሲን ያንብቡ",
    supportLinkLabel: "ድጋፍ ያግኙ (/support)",
    backHomeLabel: "ወደ መነሻ ገጽ ተመለስ",
    sections: [
      {
        id: "acceptance",
        heading: "1. ውሉን መቀበል እና የብቁነት መስፈርቶች",
        paragraphs: [
          "በKinKeep ላይ መለያ ሲመዘገቡ፣ በኢሜይል ወይም በGoogle ሲገቡ፣ የቤተሰብ ግብዣ ሲቀበሉ ወይም መድረኩን ሲጠቀሙ በዚህ የአገልግሎት ውል እና በግላዊነት ፖሊሲያችን ለመገዛት ተስማምተዋል።",
          "ትክክለኛ የግል መረጃ (ሙሉ ስም እና የእርስዎ የሆነ ኢሜይል) ማቅረብ እና በGoogle ካልሆነ በስተቀር በኢሜይል የሚላክ የማረጋገጫ ኮድ (OTP) ወይም ሊንክ ማረጋገጥ ይጠበቅብዎታል።",
        ],
        callout: {
          type: "review",
          title: "[ህጋዊ ማረጋገጫ ያስፈልጋል] የድርጅት ስም እና የዕድሜ ገደብ",
          body: "መድረኩ በይፋ ከመከፈቱ በፊት የአስተዳዳሪ ድርጅቱን ህጋዊ ስም፣ ሀገር እና ዝቅተኛ የተጠቃሚ ዕድሜ ያረጋግጡ።",
        },
      },
      {
        id: "accounts-security",
        heading: "2. መለያዎች፣ ማረጋገጫ እና የክፍለ-ጊዜ ደህንነት",
        paragraphs: [
          "የይለፍ ቃልዎን፣ የኢሜይል OTP ኮዶችን፣ የይለፍ ቃል መቀየሪያ ሊንኮችን እና የግል ግብዣ ሊንኮችን መጠበቅ የእርስዎ ኃላፊነት ነው። KinKeep የይለፍ ቃሎችን በArgon2 (እና PBKDF2) ሃሽ አድርጎ ያስቀምጣል፤ እንዲሁም ንቁ ግንኙነቶችን በJWT ቶከኖች ያረጋግጣል።",
          "በመገለጫ ገጽዎ (/profile) ውስጥ ንቁ መሳሪያዎችን መመልከት እና ማቋረጥ ይችላሉ። የመድረክ አስተዳዳሪዎች ውሉን የሚጥሱ ወይም ለደህንነት ስጋት የሆኑ መለያዎችን ሊያግዱ ይችላሉ።",
        ],
      },
      {
        id: "workspaces-roles",
        heading: "3. የቤተሰብ ስፍራዎች፣ ሚናዎች እና የውርስ ተተኪነት",
        paragraphs: [
          "KinKeep የእያንዳንዱን ቤተሰብ መረጃ በተለየ የቤተሰብ ስፍራ ውስጥ ያስቀምጣል፤ መዳረሻውም በአባልነት እና በሚና ፈቃዶች ይቆጣጠራል፦",
        ],
        bullets: [
          "የቤተሰብ ባለቤት እና የቅርስ ጠባቂ (Owner / Legacy Steward)፡ የስፍራውን አጠቃላይ ቁጥጥር፣ የደንበኝነት ምዝገባና ክፍያ፣ የሚና አስተዳደር፣ የተተኪ ስያሜ እና ስፍራውን የማህደር/መሰረዝ ስልጣን አላቸው።",
          "አስተዳዳሪ (Admin)፡ ግብዣዎችን፣ አባላትን፣ የእንግዶች ፎቶ ማጽደቅን፣ የዛፍ ማሻሻያ ግምገማን እና ቅንብሮችን ያስተዳድራል።",
          "አርታኢ (Editor)፡ የዘር ሐረግ ሰዎችን፣ ዝምድናዎችን፣ ታሪኮችን እና ዝግጅቶችን ይጨምራል ወይም ያስተካክላል።",
          "አስተዋጽኦ አድራጊ / ገምጋሚ (Contributor / Reviewer)፡ ትውስታዎችንና ታሪኮችን ይጭናል ወይም ሀሳቦችን ይገመግማል።",
          "አባል / ተመልካች (Member / Viewer)፡ የተፈቀዱ የዘር ዛፎችን፣ ታሪኮችን፣ ዝግጅቶችን እና ትውስታዎችን ይመለከታል።",
          "የትውልድ ተተኪነት (Legacy Succession)፡ የአሁኑ ጠባቂ ተተኪ መሰየም ይችላል፤ ይህም የቤተሰብ መረጃና ምዝገባ ሳይቋረጥ ወደ ቀጣይ ትውልድ እንዲተላለፍ ያስችላል።",
        ],
      },
      {
        id: "content-ownership",
        heading: "4. የቤተሰብ ይዘት ባለቤትነት እና የአገልግሎት ፈቃድ",
        paragraphs: [
          "ወደ KinKeep የሚጭኗቸው ፎቶዎች፣ ቪዲዮዎች፣ የድምፅ ቅጂዎች፣ ሰነዶች፣ ታሪኮች፣ የጊዜ መስመር ክንውኖች እና የዘር መረጃዎች ሁሉ ሙሉ ባለቤትነት የእርስዎ እና የቤተሰብ ስፍራዎ ነው።",
          "አገልግሎቱን ለመስጠት ሲባል KinKeep እነዚህን ይዘቶች በተፈቀደለት የቤተሰብ ስፍራዎ ውስጥ እንዲያስተናግድ፣ እንዲያከማች፣ ቅድመ-እይታ እንዲያዘጋጅ፣ ወደ .ZIP እንዲያወርድ እና ለቤተሰብ አባላት እንዲያሳይ የተገደበ ፈቃድ ሰጥተዋል።",
          "በህይወት ያሉ ዘመዶችን ወይም የሌሎች ሰዎችን ፎቶና ታሪክ ከመጫንዎ በፊት ተገቢውን ፈቃድ ማግኘት የእርስዎ ኃላፊነት ነው።",
        ],
      },
      {
        id: "events-qr",
        heading: "5. የቤተሰብ ዝግጅቶች፣ የቦታ ፍለጋ እና የQR እንግዳ መስቀያ",
        paragraphs: [
          "የዝግጅት አዘጋጆች በግሪጎሪያን እና በኢትዮጵያ ቀን አቆጣጠር የተመዘገቡ ዝግጅቶችን መፍጠር፣ የሽፋን ፎቶ መስቀል፣ የRSVP ተሳታፊዎችን መከታተል እና በOpenStreetMap Nominatim አማካኝነት ትክክለኛ ቦታ መፈለግ ይችላሉ።",
          "የዝግጅት QR ኮድ ሲከፍቱ (/events/upload/<guestToken>)፣ ሊንኩ ወይም QR ኮዱ ያለው እንግዳ መለያ ሳይከፍት የዝግጅቱን ፎቶዎች ወይም ቪዲዮዎች መጫን ይችላል።",
        ],
        bullets: [
          "የተገደበ የእንግዳ መዳረሻ፡ የQR እንግዶች ለዚያ ዝግጅት ብቻ ፎቶ መጫን ይችላሉ እንጂ የቤተሰቡን የዘር ዛፍ፣ ታሪኮች ወይም ሌላ ማህደር ማየት አይችሉም።",
          "የማጽደቅ ቁጥጥር (Moderation)፡ የአዘጋጅ ማጽደቅ ሲበራ፣ የእንግዶች ፎቶዎች ወደ ማህደሩ ከመግባታቸው በፊት በባለቤት ወይም በአስተዳዳሪ እስኪጸድቁ ድረስ በመጠባበቂያ ወረፋ ውስጥ ይቆያሉ።",
        ],
      },
      {
        id: "memories-trash",
        heading: "6. የትውስታ ማህደር፣ የማከማቻ ገደብ፣ መጣያ እና ማውረድ",
        paragraphs: [
          "እያንዳንዱ የቤተሰብ ስፍራ እንደ የደንበኝነት ዕቅዱ መጠን የማከማቻ ቦታ እና የአባላት ገደብ ይሰጠዋል። ገደቡ ሲሞላ ቦታ እስኪለቀቅ ወይም ዕቅድ እስኪያድግ አዲስ ስቀላ ሊታገድ ይችላል።",
          "የተሰረዙ ትውስታዎች መጀመሪያ ወደ መጣያ (Archive Trash) ይወሰዳሉ፤ እዚያም በባለቤት ወይም በአስተዳዳሪ ሊመለሱ ወይም በቋሚነት ሊጠፉ ይችላሉ።",
        ],
        callout: {
          type: "info",
          title: "ስለ መጣያ እና የማህደር ማውረጃ ትክክለኛ አሠራር",
          body: "የተፈቀደላቸው አስተዳዳሪዎች የቤተሰብ መረጃን በ.ZIP መልክ ማውረድ ይችላሉ። በአሁኑ ስርዓት በመጣያ ውስጥ ያሉ ንጥሎች የ30 ቀን ማስታወሻ ቢያሳዩም በቋሚነት የሚጠፉት ባለቤት ወይም አስተዳዳሪ በእጅ ሲሰርዟቸው ነው (ራስ-ሰር የጊዜ ገደብ ማጽጃ ስራ ገና አልተጨመረም)።",
        },
      },
      {
        id: "subscriptions-payments",
        heading: "7. የደንበኝነት ምዝገባ፣ ዕቅዶች እና የChapa ክፍያ",
        paragraphs: [
          "KinKeep በኢትዮጵያ ብር (ETB) ወይም በአሜሪካ ዶላር (USD) ወርሃዊና ዓመታዊ የደንበኝነት ዕቅዶችን ያቀርባል። የሚከፈሉ ዕቅዶች በሰርቨር ከተረጋገጡ በኋላ ይከፈታሉ።",
        ],
        bullets: [
          "Chapa እና የመስመር ላይ ክፍያዎች፡ የETB የመስመር ላይ ክፍያዎች በChapa ውጫዊ የክፍያ ገጽ በኩል (CBEBirr፣ Telebirr፣ Awash፣ Amole እና ካርዶች) ይከናወናሉ። እንዲሁም የTelebirr H5 እና Stripe (USD) አማራጮች አሉ።",
          "የሙከራ (Sandbox) ከቀጥታ (Live) ክፍያ፡ በሙከራ አካባቢ (PAYMENT_SANDBOX_MODE=True ወይም CHASECK_TEST-...) እውነተኛ ገንዘብ አይቆረጥም። እውነተኛ ክፍያ የሚፈጸመው የምርት (Production) ቁልፎች ሲገቡ ብቻ ነው።",
          "የባንክ ዝውውር፡ ቤተሰቦች የባንክ ማጣቀሻ ቁጥር (CBE፣ ዳሸን፣ አዋሽ) በማስገባት በመድረክ አስተዳዳሪ እንዲረጋገጥ መላክ ይችላሉ።",
          "የካርድ ወይም የፒን ቁጥር አለማከማቸት፡ የክፍያ ዝርዝሮች በቀጥታ በክፍያ አቅራቢው ገጽ ላይ ይገባሉ። KinKeep የግብይት መለያ ቁጥር (KK-TX-...)፣ ሁኔታ እና የPDF ደረሰኝ ብቻ ያስቀምጣል።",
          "ስረዛ እና እድሳት፡ ምዝገባን መሰረዝ በጊዜው መጨረሻ እድሳቱን ያቆማል እንጂ የተጫኑ የቤተሰብ ትውስታዎችን አያጠፋም።",
        ],
        callout: {
          type: "review",
          title: "[ህጋዊ ማረጋገጫ ያስፈልጋል] የገንዘብ ተመላሽ እና የታክስ ደንብ",
          body: "እውነተኛ ክፍያ ከመጀመሩ በፊት የገንዘብ ተመላሽ (Refund) ጊዜ ገደብ እና የVAT/ደረሰኝ መመሪያ ይወሰን።",
        },
      },
      {
        id: "acceptable-use",
        heading: "8. ተገቢ አጠቃቀም እና የተከለከሉ ተግባራት",
        paragraphs: [
          "መድረኩን በህጋዊ እና ለሌሎች ቤተሰቦች ደህንነቱ በተጠበቀ መልኩ መጠቀም ይኖርብዎታል። የሚከተሉት በጥብቅ የተከለከሉ ናቸው፦",
        ],
        bullets: [
          "ህገ-ወጥ፣ ያለፈቃድ የተነሱ፣ አዋራጅ፣ የጥላቻ ወይም የቅጂ መብት የሚጥሱ ይዘቶችን መጫን።",
          "ቫይረስ መጫን፣ የመግቢያ መቆጣጠሪያዎችን ለመጣስ መሞከር፣ የሌላ ቤተሰብ መረጃ ለማግኘት መሞከር ወይም የQR መስቀያን አላግባብ መጠቀም።",
          "ሀሰተኛ መለያ መፍጠር፣ ሌላ ሰው መምሰል ወይም ሀሰተኛ የባንክ ዝውውር ማጣቀሻ ማቅረብ።",
        ],
      },
      {
        id: "termination-availability",
        heading: "9. መለያን/ስፍራን ማገድ፣ መሰረዝ እና የአገልግሎት መገኘት",
        paragraphs: [
          "የቤተሰብ ባለቤት በቤተሰብ ቅንብሮች ውስጥ ስፍራውን በማህደር ማስቀመጥ ወይም በቋሚነት መሰረዝ ይችላል። አስተዳዳሪዎች ለጥገና ሲባል የጥገና ሁኔታን (/maintenance) ሊያበሩ ወይም ውል የጣሱ መለያዎችን ሊያግዱ ይችላሉ።",
          "ሁልጊዜ የማይተኩ የቤተሰብ ፎቶዎችዎን እና ፋይሎችዎን ዋና ቅጂ በግልዎ ይያዙ ወይም የKinKeep ማውረጃን ይጠቀሙ።",
        ],
      },
      {
        id: "contact-changes",
        heading: "10. የውል ማሻሻያ እና መገናኛ",
        paragraphs: [
          "የመድረኩ አገልግሎቶች ወይም ህጋዊ መስፈርቶች ሲለወጡ ይህን ውል ልናሻሽል እንችላለን።",
          "ማንኛውም ጥያቄ ወይም ቅሬታ ካለዎት በKinKeep የድጋፍ ማዕከል (/support) በኩል ሊያገኙን ይችላሉ።",
        ],
        callout: {
          type: "review",
          title: "[ህጋዊ ማረጋገጫ ያስፈልጋል] ይፋዊ የህግ ኢሜይል",
          body: "ይፋዊ የህግ/ድጋፍ ኢሜይል አድራሻ እና የለውጥ ማሳወቂያ ቀናት ብዛት ይጨመር።",
        },
      },
    ],
  },
};

export const PRIVACY_DOCUMENT: LocalizedLegalDocument = {
  en: {
    badge: "KINKEEP PRIVACY",
    title: "Privacy Policy",
    subtitle:
      "How KinKeep collects, hashes, stores, protects, and limits access to your account details, family trees, event uploads, and subscription records.",
    effectiveDateLabel: "Document Status & Last Updated:",
    effectiveDateValue: "Pre-Launch Draft · December 2026 (Pending Legal Sign-Off)",
    tocTitle: "On This Page",
    reviewBannerTitle: "Pre-Launch Privacy & Compliance Review Notice",
    reviewBannerBody:
      "Every technical safeguard described below reflects the actual implemented KinKeep architecture. Items labeled [Legal Review Needed] require organizational decisions (e.g., official Privacy Officer contact email, automated deletion SLA, and applicable national data-protection law) before public release.",
    reviewItemsTitle: "Privacy Details Flagged for Confirmation",
    reviewItems: [
      "[Legal Review Needed] Data controller legal name, registered address, and dedicated privacy contact email (privacy@...).",
      "[Legal Review Needed] Automated retention/purge schedule for soft-deleted user accounts, trashed memories, and security audit logs.",
      "[Legal Review Needed] Formal response timeline (e.g., 14 or 30 days) for manual account-deletion requests submitted via /support.",
      "[Legal Review Needed] Applicable regional data-protection compliance disclosure (for Ethiopian residents and international diaspora users).",
    ],
    crossLinkHref: "/terms",
    crossLinkLabel: "Read Terms of Service",
    supportLinkLabel: "Privacy & Data Requests (/support)",
    backHomeLabel: "Return to Home",
    sections: [
      {
        id: "what-we-collect",
        heading: "1. Information We Collect",
        paragraphs: [
          "We collect only the information needed to run your account, isolate your family spaces, deliver emails, and verify subscriptions:",
        ],
        bullets: [
          "Account & Profile Data: Full name, verified email address, optional phone number, country, city, timezone, language preference (EN/AM), theme preference, optional bio, and optional profile avatar.",
          "Credentials & Auth Metadata: Password hashes (Argon2 / PBKDF2 — we never store plaintext passwords), email OTP/token verification records, Google OAuth email/ID/name when you choose Google Sign-In, and active browser session metadata (user agent and login timestamp).",
          "Family Workspace & Genealogy Content: Family space name, ancestral origin, membership roles, invitations, legacy steward nominations, ancestor/relative profiles (names, birth/death years, biographies, photos, relationship links), stories, oral audio notes, timeline milestones, and uploaded memories.",
          "Events & QR Guest Submissions: Event dates (Gregorian & Ethiopian), venue names/coordinates, RSVP responses, guestbook wishes, and media submitted via QR guest portals alongside the uploader's entered name and optional caption.",
          "Billing & Support Records: Selected subscription plans, transaction references (KK-TX-...), payment provider names (Chapa, Telebirr, Stripe, Bank Transfer), amounts/currencies, bank transfer references entered by your workspace, PDF invoices, and support ticket messages.",
        ],
      },
      {
        id: "how-we-use",
        heading: "2. How We Use Information",
        paragraphs: [
          "KinKeep processes your data strictly to provide, secure, and support the family heritage platform:",
        ],
        bullets: [
          "Verify accounts via email OTPs or Google Sign-In and protect sessions across devices.",
          "Isolate private family trees, stories, events, and memories so only invited workspace members with appropriate roles can view or edit them.",
          "Convert dates automatically between Gregorian and Ethiopian calendars and compute family kinship paths.",
          "Moderate QR guest uploads before publishing to a family workspace and calculate real storage quotas.",
          "Initiate and verify subscription payments and generate verifiable receipts and ZIP archive exports.",
          "KinKeep does NOT sell personal or family data and does NOT serve third-party behavioral advertising.",
        ],
      },
      {
        id: "storage-protection",
        heading: "3. How Data Is Stored & Protected",
        paragraphs: [
          "Our technical safeguards match what is implemented in the KinKeep backend and frontend today:",
        ],
        bullets: [
          "Database Isolation & Passwords: Application records reside in PostgreSQL (local PostgreSQL in development; Neon managed PostgreSQL with SSL in cloud deployments). Passwords are hashed using Argon2id/Argon2 primary hashing.",
          "Private Media Storage & SHA-256 Integrity: Photos, videos, audio memos, documents, event covers, and avatars are stored via our object storage abstraction (`object_store.py`) in private S3-compatible buckets (e.g., Supabase private storage in cloud staging) or local media directories in dev — never open public S3 directories. Uploaded files are hashed with SHA-256 and streamed only through permission-checked Django endpoints.",
          "Transport & Auth Tokens: Cloud deployments enforce HTTPS/TLS. The browser client stores JWT access and refresh tokens plus UI preferences (`kinkeep_access_token`, `kinkeep_refresh_token`, language, and dark/light theme) in `localStorage` and session cookies, and sends Authorization headers over API calls.",
          "No Overstated Encryption Claims: While passwords are one-way hashed and media sits in private server-gated buckets over TLS, family text and media files are not end-to-end client-side ('zero-knowledge') encrypted, because the server processes ZIP exports, search, kinship calculation, and thumbnails.",
        ],
      },
      {
        id: "third-parties-sharing",
        heading: "4. Third-Party Services & Data Sharing",
        paragraphs: [
          "We share data only when necessary to operate requested features or with trusted infrastructure providers:",
        ],
        bullets: [
          "Members of Your Family Workspace: Content you post in a Family Workspace is visible to other members of that same workspace according to their assigned roles.",
          "Authentication & Email Delivery: Google OAuth (only if you click 'Continue with Google') and Resend API / SMTP email servers (to deliver OTP verification codes, password resets, and invitations).",
          "Payment Processors: Chapa (checkout.chapa.co / api.chapa.co), Telebirr, or Stripe receive checkout initialization details (amount, currency, name, email, tx_ref) when your billing admin initiates checkout. KinKeep never sees or stores raw card numbers or mobile wallet PINs.",
          "Map & Venue Search: When searching for an event venue, the search text you type is queried against OpenStreetMap Nominatim, and saved map previews load OpenStreetMap embed tiles.",
          "Cloud Hosting Infrastructure: Render (web/API hosting), Neon (PostgreSQL database hosting), and Supabase Storage (private S3-compatible media object hosting) in cloud deployments.",
        ],
      },
      {
        id: "admin-boundary",
        heading: "5. Platform Administrator Privacy Safeguard",
        paragraphs: [
          "Platform Super Admins maintain platform uptime, billing reconciliation (e.g., verifying manual bank transfers), abuse/suspension enforcement, support ticket resolution, and immutable security audit logs.",
          "Platform administrators do NOT have normal workspace navigation tools to browse your private family tree, read family stories, or view private family photo albums unless you specifically authorize or share details inside a Support Ticket.",
        ],
      },
      {
        id: "your-rights-controls",
        heading: "6. Your Rights: Access, Update, Export & Deletion",
        paragraphs: [
          "Depending on your role and account settings, KinKeep provides concrete self-service and request-based controls:",
        ],
        bullets: [
          "Access & Update Profile (/profile): Edit your name, phone number, city, country, timezone, language, theme, bio, password, and remove or replace your profile photo anytime.",
          "Manage Active Sessions (/profile): Inspect active login devices and revoke any individual session or all other sessions immediately.",
          "Export Family Archive: Family Owners and billing/admin stewards can export their Family Workspace records as a downloadable .ZIP archive.",
          "Workspace Archival & Deletion (/[familySlug]/settings): Family Owners can archive a workspace or permanently delete an entire Family Workspace from the database.",
          "Memory Trash & Removal: Authorized editors/admins can move individual memories to Archive Trash and permanently purge them.",
          "Full Personal Account Deletion Request: Self-serve instant account self-deletion is not yet automated in Profile settings; you can submit an account or personal-data deletion request anytime via the Support Center (/support).",
        ],
        callout: {
          type: "review",
          title: "[Legal Review Needed] Deletion SLA & Retention Windows",
          body: "Confirm automated retention periods for soft-deleted accounts, security audit logs, and manual deletion response SLAs before public launch.",
        },
      },
      {
        id: "cookies-storage",
        heading: "7. Browser Storage & Essential Cookies",
        paragraphs: [
          "KinKeep does not use third-party advertising trackers or marketing analytics pixels.",
          "We use strictly essential browser `localStorage` and session cookies solely to keep you signed in (`kinkeep_access_token`, `kinkeep_refresh_token`), remember your chosen language (`en` / `am`), remember your Light/Dark theme, and remember collapsed sidebar state.",
        ],
      },
      {
        id: "contact-updates",
        heading: "8. Policy Updates & Privacy Contact",
        paragraphs: [
          "We may revise this Privacy Policy as new features or legal requirements take effect. Material changes will update the effective date at the top of this page.",
          "To exercise privacy rights, request personal account deletion, or ask how your family's data is handled, open a ticket in our Support Center (/support).",
        ],
        callout: {
          type: "review",
          title: "[Legal Review Needed] Privacy Officer & Entity Contact",
          body: "Insert your official Privacy Contact Email (e.g., privacy@...) and Data Controller physical address once finalized.",
        },
      },
    ],
  },
  am: {
    badge: "የKINKEEP ግላዊነት",
    title: "የግላዊነት ፖሊሲ (Privacy Policy)",
    subtitle:
      "KinKeep የመለያ መረጃዎን፣ የቤተሰብ ዛፎችን፣ የዝግጅት ስቀላዎችን እና የክፍያ መዝገቦችን እንዴት እንደሚሰበስብ፣ እንደሚያከማች እና እንደሚጠብቅ ይገልጻል።",
    effectiveDateLabel: "የሰነድ ሁኔታ እና የመጨረሻ ማሻሻያ፡",
    effectiveDateValue: "ከመለቀቁ በፊት የተዘጋጀ · ታህሳስ 2026 (ህጋዊ ማረጋገጫ የሚጠብቅ)",
    tocTitle: "በዚህ ገጽ ውስጥ",
    reviewBannerTitle: "ከይፋዊ መለቀቅ በፊት የግላዊነት ማረጋገጫ ማስታወሻ",
    reviewBannerBody:
      "እዚህ የተገለጹት የቴክኒክ ጥበቃዎች በKinKeep ኮድ ውስጥ በተግባር የተገነቡ ናቸው። [ህጋዊ ማረጋገጫ ያስፈልጋል] የተባሉ ነጥቦች በይፋ ከመከፈቱ በፊት በአመራር/ህግ ባለሙያ መረጋገጥ አለባቸው።",
    reviewItemsTitle: "መረጋገጥ ያለባቸው የግላዊነት ዝርዝሮች",
    reviewItems: [
      "[ህጋዊ ማረጋገጫ ያስፈልጋል] የመረጃ ተቆጣጣሪ ህጋዊ ስም፣ አድራሻ እና የግላዊነት ጥያቄ ኢሜይል (privacy@...)።",
      "[ህጋዊ ማረጋገጫ ያስፈልጋል] የተሰረዙ መለያዎች እና የኦዲት መዝገቦች የሚቆዩበት ትክክለኛ የጊዜ ገደብ።",
      "[ህጋዊ ማረጋገጫ ያስፈልጋል] በ/support በኩል ለሚቀርቡ የመለያ መሰረዝ ጥያቄዎች ምላሽ የሚሰጥበት ጊዜ (ለምሳሌ 14 ወይም 30 ቀናት)።",
      "[ህጋዊ ማረጋገጫ ያስፈልጋል] ለኢትዮጵያ እና ለውጭ ሀገር ተጠቃሚዎች የሚተገበሩ የመረጃ ጥበቃ ህጎች ማብራሪያ።",
    ],
    crossLinkHref: "/terms",
    crossLinkLabel: "የአገልግሎት ውሉን ያንብቡ",
    supportLinkLabel: "የግላዊነት እና የመረጃ ጥያቄ (/support)",
    backHomeLabel: "ወደ መነሻ ገጽ ተመለስ",
    sections: [
      {
        id: "what-we-collect",
        heading: "1. የምንሰበስበው መረጃ",
        paragraphs: [
          "KinKeep መለያዎን ለማስተዳደር፣ የቤተሰብ ስፍራዎችን ለመለየት፣ ኢሜይል ለመላክ እና ክፍያ ለማረጋገጥ አስፈላጊ የሆኑ መረጃዎችን ብቻ ይሰበስባል፦",
        ],
        bullets: [
          "የመለያ እና መገለጫ መረጃ፡ ሙሉ ስም፣ የተረጋገጠ ኢሜይል፣ አማራጭ ስልክ ቁጥር፣ ሀገር፣ ከተማ፣ የሰዓት ሰቅ፣ ቋንቋ (እንግሊዝኛ/አማርኛ)፣ ገጽታ (ብርሃን/ጨለማ)፣ መግለጫ እና የመገለጫ ፎቶ።",
          "የደህንነት መረጃ፡ በArgon2/PBKDF2 የተመሰጠረ የይለፍ ቃል (ግልጽ የይለፍ ቃል በፍጹም አይቀመጥም)፣ የኢሜይል OTP መዝገቦች፣ በGoogle ሲገቡ ከGoogle የሚገኝ መረጃ እና የመሳሪያ/ክፍለ-ጊዜ መረጃ።",
          "የቤተሰብ ስፍራ እና የዘር ሐረግ ይዘት፡ የቤተሰብ ስም፣ የትውልድ ቦታ፣ ሚናዎች፣ ግብዣዎች፣ የሰዎች መገለጫዎች፣ ዝምድናዎች፣ ታሪኮች፣ የድምፅ ቅጂዎች፣ የጊዜ መስመር እና የተጫኑ ትውስታዎች።",
          "ዝግጅቶች እና የQR እንግዳ ስቀላዎች፡ የግሪጎሪያንና የኢትዮጵያ ቀናት፣ የቦታ ስም/መጋጠሚያ፣ RSVP ምላሾች፣ የምኞት መልዕክቶች እና በQR መግቢያ የተላኩ ፎቶዎች።",
          "የክፍያ እና ድጋፍ መዝገቦች፡ የምዝገባ ዕቅድ፣ የግብይት መለያ (KK-TX-...)፣ የክፍያ ዘዴ (Chapa፣ Telebirr፣ Stripe፣ ባንክ)፣ መጠን፣ የባንክ ማጣቀሻ ቁጥር፣ የPDF ደረሰኞች እና የድጋፍ መልዕክቶች።",
        ],
      },
      {
        id: "how-we-use",
        heading: "2. መረጃውን እንዴት እንደምንጠቀምበት",
        paragraphs: [
          "መረጃዎን የምንጠቀመው አገልግሎቱን ለመስጠት፣ ደህንነትን ለመጠበቅ እና ድጋፍ ለማድረግ ብቻ ነው፦",
        ],
        bullets: [
          "መለያዎችን በኢሜይል OTP ወይም በGoogle ማረጋገጥ እና መግቢያዎችን መጠበቅ።",
          "የእያንዳንዱን ቤተሰብ የዘር ዛፍ፣ ታሪኮች፣ ዝግጅቶች እና ትውስታዎች በሚና ፈቃድ ለብቻ ተለይቶ እንዲጠበቅ ማድረግ።",
          "ቀናትን በግሪጎሪያን እና በኢትዮጵያ አቆጣጠር መካከል መለወጥ እና የቤተሰብ ዝምድናን ማስላት።",
          "የእንግዶች QR ፎቶዎችን ከመታተማቸው በፊት ለአዘጋጅ ማጽደቂያ ማቅረብ እና የማከማቻ መጠንን ማስላት።",
          "ክፍያዎችን ማረጋገጥ፣ ደረሰኞችን ማመንጨት እና የ.ZIP ማህደር ማውረጃ ማዘጋጀት።",
          "KinKeep የግል ወይም የቤተሰብ መረጃን በፍጹም አይሸጥም፤ እንዲሁም የሶስተኛ ወገን ማስታወቂያ አያሳይም።",
        ],
      },
      {
        id: "storage-protection",
        heading: "3. መረጃ እንዴት እንደሚቀመጥ እና እንደሚጠበቅ",
        paragraphs: [
          "በKinKeep ሲስተም ውስጥ የተገነቡ የደህንነት መከላከያዎች የሚከተሉት ናቸው፦",
        ],
        bullets: [
          "ዳታቤዝ እና የይለፍ ቃል፡ መረጃዎች በPostgreSQL (በደመና ላይ Neon PostgreSQL በSSL) ውስጥ ይቀመጣሉ። የይለፍ ቃሎች በArgon2 ሃሽ ይደረጋሉ።",
          "ግላዊ የሚዲያ ማከማቻ እና SHA-256፡ ፎቶዎች፣ ቪዲዮዎች፣ ድምፆች እና ሰነዶች በግላዊ የS3 ማከማቻ (`object_store.py` / Supabase Storage በደመና፣ ወይም በአካባቢያዊ ዲስክ) ይቀመጣሉ እና በDjango የፈቃድ ማረጋገጫ በኩል ብቻ ይሰራጫሉ።",
          "ግንኙነት እና ቶከኖች፡ ደመና ላይ ግንኙነት በHTTPS/TLS ይጠበቃል። አሳሹ የመግቢያ JWT ቶከኖችን እና የቋንቋ/ገጽታ ምርጫዎችን በ`localStorage` እና ኩኪ ውስጥ ያስቀምጣል።",
          "ግልጽ የምስጠራ ወሰን፡ የይለፍ ቃሎች ሃሽ ቢደረጉም እና ፋይሎች በግላዊ ማከማቻ ውስጥ ቢቀመጡም፣ ሰርቨሩ ZIP ማውረድ እና ፍለጋ እንዲሰራ ስለሚያስፈልግ የቤተሰብ ጽሑፎችና ፎቶዎች ከመሳሪያ-ወደ-መሳሪያ (End-to-End Zero-Knowledge) የተመሰጠሩ አይደሉም።",
        ],
      },
      {
        id: "third-parties-sharing",
        heading: "4. የሶስተኛ ወገን አገልግሎቶች እና መረጃ ማጋራት",
        paragraphs: [
          "መረጃ የሚጋራው አገልግሎቱን ለማስኬድ አስፈላጊ ሲሆን ብቻ ነው፦",
        ],
        bullets: [
          "የቤተሰብ ስፍራዎ አባላት፡ በቤተሰብ ስፍራ ውስጥ የሚለጥፉት ይዘት እንደየሚናቸው ለተጋበዙ አባላት ይታያል።",
          "ማረጋገጫ እና ኢሜይል፡ Google OAuth (በGoogle ሲገቡ ብቻ) እና Resend / SMTP የኢሜይል አገልግሎት (OTP፣ የይለፍ ቃል መቀየሪያ እና ግብዣ ለመላክ)።",
          "የክፍያ አቅራቢዎች፡ ክፍያ ሲጀምሩ Chapa (`checkout.chapa.co`)፣ Telebirr ወይም Stripe የክፍያ መጠን፣ ስም፣ ኢሜይል እና tx_ref ይቀበላሉ። KinKeep የካርድ ቁጥር ወይም ፒን አያይም፣ አያስቀምጥም።",
          "የካርታ ፍለጋ፡ የዝግጅት ቦታ ሲፈልጉ የጻፉት የቦታ ስም ወደ OpenStreetMap Nominatim ይላካል።",
          "የደመና መሠረተ ልማት፡ በኦንላይን Staging አካባቢ Render (ሰርቨር)፣ Neon (PostgreSQL) እና Supabase Storage (ፋይሎች)።",
        ],
      },
      {
        id: "admin-boundary",
        heading: "5. የመድረክ አስተዳዳሪ የግላዊነት ገደብ",
        paragraphs: [
          "የመድረክ ዋና አስተዳዳሪዎች የሰርቨሩን ጤንነት፣ የባንክ ዝውውር ማረጋገጫን፣ የድጋፍ ጥያቄዎችን እና የኦዲት መዝገቦችን ብቻ ይቆጣጠራሉ።",
          "በድጋፍ ጥያቄ (/support) ውስጥ በግልጽ ካልተጋራ በስተቀር አስተዳዳሪዎች የቤተሰብዎን ግላዊ የዘር ዛፍ፣ ታሪኮች ወይም ፎቶዎች የሚያዩበት መደበኛ መዳረሻ የላቸውም።",
        ],
      },
      {
        id: "your-rights-controls",
        heading: "6. የእርስዎ መብቶች፡ መዳረስ፣ ማስተካከል፣ ማውረድ እና መሰረዝ",
        paragraphs: [
          "በKinKeep ውስጥ መረጃዎን ለመቆጣጠር የሚከተሉትን ማድረግ ይችላሉ፦",
        ],
        bullets: [
          "መገለጫ ማስተካከል (/profile)፡ ስም፣ ስልክ፣ ከተማ፣ ሀገር፣ ቋንቋ፣ ገጽታ፣ የይለፍ ቃል እና የመገለጫ ፎቶን በማንኛውም ጊዜ ማዘመን ወይም ማጥፋት።",
          "ንቁ ክፍለ-ጊዜዎችን ማቋረጥ (/profile)፡ የገቡባቸውን መሳሪያዎች ማየት እና ማቋረጥ።",
          "ማህደር ማውረድ፡ የቤተሰብ ባለቤቶች እና አስተዳዳሪዎች መረጃቸውን በ.ZIP ማውረድ ይችላሉ።",
          "ስፍራን ማህደር ማድረግ ወይም መሰረዝ፡ የቤተሰብ ባለቤት በቅንብሮች ውስጥ ስፍራውን መዝጋት ወይም በቋሚነት መሰረዝ ይችላል።",
          "ሙሉ መለያ መሰረዝ፡ ራስ-ሰር መለያ መሰረዣ ቁልፍ ገና ስላልተካተተ፣ መለያዎ ወይም የግል መረጃዎ እንዲሰረዝ በ/support በኩል ጥያቄ ማቅረብ ይችላሉ።",
        ],
        callout: {
          type: "review",
          title: "[ህጋዊ ማረጋገጫ ያስፈልጋል] የመሰረዝ ጊዜ ገደብ",
          body: "መድረኩ ከመከፈቱ በፊት ለመለያ መሰረዝ ጥያቄዎች ምላሽ የሚሰጥበትን ቀናት ብዛት ይወስኑ።",
        },
      },
      {
        id: "cookies-storage",
        heading: "7. የአሳሽ ማከማቻ እና አስፈላጊ ኩኪዎች",
        paragraphs: [
          "KinKeep የሶስተኛ ወገን የማስታወቂያ መከታተያ ኩኪዎችን አይጠቀምም።",
          "በአሳሹ `localStorage` እና ኩኪዎች ውስጥ የመግቢያ ቶከኖችን (`kinkeep_access_token`, `kinkeep_refresh_token`)፣ የቋንቋ ምርጫን (`en`/`am`)፣ የገጽታ ምርጫን እና የምናሌ ሁኔታን ብቻ እናስቀምጣለን።",
        ],
      },
      {
        id: "contact-updates",
        heading: "8. የፖሊሲ ማሻሻያ እና መገናኛ",
        paragraphs: [
          "ይህ ፖሊሲ አዲስ አገልግሎት ሲጨመር ሊሻሻል ይችላል።",
          "ማንኛውም የግላዊነት ጥያቄ ወይም የመረጃ መሰረዝ ጥያቄ ካለዎት በድጋፍ ማዕከል (/support) በኩል ያግኙን።",
        ],
        callout: {
          type: "review",
          title: "[ህጋዊ ማረጋገጫ ያስፈልጋል] የግላዊነት ተጠሪ ኢሜይል",
          body: "ይፋዊ የግላዊነት ኢሜይል (privacy@...) እና የድርጅቱ ሙሉ አድራሻ ሲጸድቅ ይጨመር።",
        },
      },
    ],
  },
};
