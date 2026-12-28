// Shared blog posts data - can be migrated to Supabase later

export interface BlogPost {
  slug: string;
  title: { el: string; en: string };
  excerpt: { el: string; en: string };
  date: string;
  category: { el: string; en: string };
  readTime: { el: string; en: string };
  image: string;
  content?: { el: string; en: string };
}

export const initialBlogPosts: BlogPost[] = [
  {
    slug: "ugc-vs-influencer-marketing",
    title: {
      el: "UGC vs Influencer Marketing: Ποιο Χρειάζεται η Επιχείρησή Σας;",
      en: "UGC vs Influencer Marketing: Which Does Your Brand Need?"
    },
    excerpt: {
      el: "UGC ή influencer marketing; Μάθετε τη διαφορά, πότε συμφέρει το καθένα, πόσο κοστίζει και πώς να τα συνδυάσετε για καλύτερα αποτελέσματα με μικρό budget.",
      en: "UGC or influencer marketing? Learn the difference, when each one pays off, what it costs, and how to combine both for better results on a small budget."
    },
    date: "2026-12-28",
    category: { el: "Strategy", en: "Strategy" },
    readTime: { el: "7 λεπτά", en: "7 min" },
    image: "https://images.unsplash.com/photo-1611926653458-09294b3142bf?w=800&q=80"
  },
  {
    slug: "influencer-marketing-guide-2025",
    title: {
      el: "Ο Ολοκληρωμένος Οδηγός Influencer Marketing 2025",
      en: "The Complete Influencer Marketing Guide 2025"
    },
    excerpt: {
      el: "Ανακαλύψτε τις τελευταίες τάσεις, τις καλύτερες πρακτικές και τις στρατηγικές για αποτελεσματικό μάρκετινγκ από influencers. Από την επιλογή του κατάλληλου δημιουργού μέχρι τη μέτρηση της απόδοσης επένδυσης.",
      en: "Discover the latest trends, best practices and strategies for effective influencer marketing. From choosing the right creator to measuring ROI."
    },
    date: "2025-01-15",
    category: { el: "Marketing", en: "Marketing" },
    readTime: { el: "8 λεπτά", en: "8 min" },
    image: "https://images.unsplash.com/photo-1611224923853-80b023f02d71?w=800&q=80"
  },
  {
    slug: "how-to-become-successful-influencer",
    title: {
      el: "Πώς να Γίνετε Επιτυχημένος Influencer: 10 Σημαντικές Συμβουλές",
      en: "How to Become a Successful Influencer: 10 Important Tips"
    },
    excerpt: {
      el: "Μάθετε τα βασικά μυστικά για να ξεκινήσετε την καριέρα σας ως influencer. Από τη δημιουργία ποιοτικού περιεχομένου μέχρι την ανάπτυξη πιστού κοινού.",
      en: "Learn the basic secrets to start your career as an influencer. From creating quality content to growing a loyal audience."
    },
    date: "2025-01-10",
    category: { el: "Influencers", en: "Influencers" },
    readTime: { el: "10 λεπτά", en: "10 min" },
    image: "https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?w=800&q=80"
  },
  {
    slug: "micro-vs-macro-influencers",
    title: {
      el: "Micro vs Macro Influencers: Ποιοι Είναι Καλύτεροι;",
      en: "Micro vs Macro Influencers: Which Are Better?"
    },
    excerpt: {
      el: "Συγκρίνετε μικρο και μακρο influencers. Μάθετε πότε να επιλέξετε τον καθένα, πλεονεκτήματα και μειονεκτήματα, και πώς να μεγιστοποιήσετε την απόδοση επένδυσής σας.",
      en: "Compare micro and macro influencers. Learn when to choose each, pros and cons, and how to maximize your ROI."
    },
    date: "2025-01-05",
    category: { el: "Strategy", en: "Strategy" },
    readTime: { el: "7 λεπτά", en: "7 min" },
    image: "https://images.unsplash.com/photo-1553877522-43269d4ea984?w=800&q=80"
  },
  {
    slug: "instagram-tiktok-youtube-comparison",
    title: {
      el: "Instagram vs TikTok vs YouTube: Ποια Πλατφόρμα για Influencer Marketing;",
      en: "Instagram vs TikTok vs YouTube: Which Platform for Influencer Marketing?"
    },
    excerpt: {
      el: "Μια αναλυτική σύγκριση των κύριων πλατφορμών κοινωνικών δικτύων για μάρκετινγκ από influencers. Μάθετε ποια πλατφόρμα ταιριάζει καλύτερα στην επωνυμία σας.",
      en: "An analytical comparison of the main social media platforms for influencer marketing. Learn which platform best fits your brand."
    },
    date: "2024-12-28",
    category: { el: "Platforms", en: "Platforms" },
    readTime: { el: "9 λεπτά", en: "9 min" },
    image: "https://images.unsplash.com/photo-1611262588024-d12430b98920?w=800&q=80"
  },
  {
    slug: "measuring-influencer-marketing-roi",
    title: {
      el: "Πώς να Μετρήσετε το ROI του Influencer Marketing",
      en: "How to Measure Influencer Marketing ROI"
    },
    excerpt: {
      el: "Μάθετε ποια μετρικά να παρακολουθείτε, πώς να υπολογίζετε το ROI και να αποδεικνύετε την αξία των καμπανιών με influencers στη διοίκηση.",
      en: "Learn which metrics to track, how to calculate ROI and prove the value of influencer campaigns to your CEO."
    },
    date: "2024-12-20",
    category: { el: "Analytics", en: "Analytics" },
    readTime: { el: "6 λεπτά", en: "6 min" },
    image: "https://images.unsplash.com/photo-1551288049-bebda4e38f71?w=800&q=80"
  },
  {
    slug: "engagement-rate-explained",
    title: {
      el: "Engagement Rate: Τι Είναι και Πώς να το Υπολογίσετε",
      en: "Engagement Rate: What It Is and How to Calculate It"
    },
    excerpt: {
      el: "Μάθετε τι είναι το engagement rate, γιατί έχει σημασία και πώς να το υπολογίσετε. Η κατανόηση αυτού του μετρικού είναι κρίσιμη για επιτυχημένο influencer marketing.",
      en: "Learn what engagement rate is, why it matters, and how to calculate it. Understanding this metric is crucial for successful influencer marketing."
    },
    date: "2025-01-12",
    category: { el: "Analytics", en: "Analytics" },
    readTime: { el: "7 λεπτά", en: "7 min" },
    image: "https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=800&q=80"
  },
  {
    slug: "negotiating-influencer-rates",
    title: {
      el: "Πώς να Διαπραγματευτείτε Τιμές με Influencers: Ολοκληρωμένος Οδηγός",
      en: "How to Negotiate Rates with Influencers: Complete Guide"
    },
    excerpt: {
      el: "Μάθετε πώς να διαπραγματεύεστε δίκαιες τιμές με influencers, ποιους παράγοντες να λαμβάνετε υπόψη και πώς να καταλήγετε σε συμφωνίες win-win και για τις δύο πλευρές.",
      en: "Learn how to negotiate fair prices with influencers, what factors to consider, and how to create win-win agreements for both parties."
    },
    date: "2025-01-08",
    category: { el: "Strategy", en: "Strategy" },
    readTime: { el: "8 λεπτά", en: "8 min" },
    image: "https://images.unsplash.com/photo-1552664730-d307ca884978?w=800&q=80"
  },
  {
    slug: "fake-followers-detection",
    title: {
      el: "Πώς να Ανιχνεύσετε Fake Followers: Οδηγός για Επωνυμίες",
      en: "How to Detect Fake Followers: Guide for Brands"
    },
    excerpt: {
      el: "Μάθετε τα σημάδια προειδοποίησης για ψεύτικους ακολούθους, τα εργαλεία που μπορείτε να χρησιμοποιήσετε και πώς να προστατευτείτε από influencers με ψεύτικο κοινό.",
      en: "Learn the warning signs of fake followers, tools you can use, and how to protect yourself from influencers with fake audiences."
    },
    date: "2025-01-03",
    category: { el: "Strategy", en: "Strategy" },
    readTime: { el: "6 λεπτά", en: "6 min" },
    image: "https://images.unsplash.com/photo-1553484771-371a605b060b?w=800&q=80"
  },
  {
    slug: "influencer-contract-essentials",
    title: {
      el: "Τι να Συμπεριλάβετε σε Influencer Contract: Essential Clauses",
      en: "What to Include in Influencer Contract: Essential Clauses"
    },
    excerpt: {
      el: "Μάθετε τα essential clauses που πρέπει να υπάρχουν σε ένα influencer contract για να προστατεύσετε το brand σας και να εξασφαλίσετε clear expectations.",
      en: "Learn the essential clauses that should be in an influencer contract to protect your brand and ensure clear expectations."
    },
    date: "2024-12-15",
    category: { el: "Legal", en: "Legal" },
    readTime: { el: "9 λεπτά", en: "9 min" },
    image: "https://images.unsplash.com/photo-1450101499163-c8848c66ca85?w=800&q=80"
  },
  {
    slug: "building-brand-influencer-relationships",
    title: {
      el: "Πώς να Χτίσετε Μακροπρόθεσμες Σχέσεις με Influencers",
      en: "How to Build Long-Term Relationships with Influencers"
    },
    excerpt: {
      el: "Ανακαλύψτε στρατηγικές για τη δημιουργία μακροπρόθεσμων σχέσεων με influencers. Οι μακροπρόθεσμες συνεργασίες οδηγούν σε καλύτερο περιεχόμενο, υψηλότερη απόδοση και αυθεντική αναπαράσταση της επωνυμίας.",
      en: "Discover strategies for building lasting relationships with influencers. Long-term partnerships lead to better content, higher ROI, and authentic brand representation."
    },
    date: "2024-12-10",
    category: { el: "Strategy", en: "Strategy" },
    readTime: { el: "7 λεπτά", en: "7 min" },
    image: "https://images.unsplash.com/photo-1556761175-4b46a572b786?w=800&q=80"
  }
];

export function sortBlogPostsByDate(posts: BlogPost[]): BlogPost[] {
  return [...posts].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

/** Related posts: same category first, then others, each group newest-first (deterministic). */
export function getRelatedBlogPosts(slug: string, limit = 3): BlogPost[] {
  const current = initialBlogPosts.find((p) => p.slug === slug);
  const others = initialBlogPosts.filter((p) => p.slug !== slug);
  if (!current) {
    return sortBlogPostsByDate(others).slice(0, limit);
  }
  const categoryKey = current.category.en;
  const sameCategory = sortBlogPostsByDate(others.filter((p) => p.category.en === categoryKey));
  const rest = sortBlogPostsByDate(others.filter((p) => p.category.en !== categoryKey));
  return [...sameCategory, ...rest].slice(0, limit);
}

/** Canonical post list for SSR (Greek / English blog index). */
export function getBlogPostsForIndex(): BlogPost[] {
  return sortBlogPostsByDate(initialBlogPosts);
}

const BLOG_CARD_IMAGE_SIZES =
  "(max-width: 767px) 100vw, (max-width: 1023px) 50vw, (max-width: 1535px) 33vw, 25vw";

export { BLOG_CARD_IMAGE_SIZES };

const bundledBlogPostsBySlug = new Map(initialBlogPosts.map((p) => [p.slug, p]));

function getBundledContentFromWindow(slug: string): { el: string; en: string } | undefined {
  const hardcodedPosts = (window as { __blogPostsContent?: Record<string, BlogPost> }).__blogPostsContent;
  const content = hardcodedPosts?.[slug]?.content;
  if (content && (content.el || content.en)) {
    return content;
  }
  return undefined;
}

function isBundledBlogSlug(slug: string): boolean {
  return bundledBlogPostsBySlug.has(slug);
}

/** Prefer repo bundle for bundled slugs; keep localStorage-only (custom) posts unchanged. */
function applyBundledFieldsToPost(stored: BlogPost): BlogPost {
  const bundled = bundledBlogPostsBySlug.get(stored.slug);
  if (!bundled) return stored;

  const contentFromBundle = getBundledContentFromWindow(stored.slug);
  return {
    ...stored,
    title: bundled.title,
    excerpt: bundled.excerpt,
    date: bundled.date,
    category: bundled.category,
    readTime: bundled.readTime,
    image: bundled.image,
    content: contentFromBundle ?? bundled.content ?? stored.content,
  };
}

function mergeClientBlogPosts(storedPosts: BlogPost[]): { posts: BlogPost[]; changed: boolean } {
  const storedBySlug = new Map(storedPosts.map((p) => [p.slug, p]));
  const merged: BlogPost[] = [];
  let changed = false;

  for (const stored of storedPosts) {
    if (isBundledBlogSlug(stored.slug)) {
      const next = applyBundledFieldsToPost(stored);
      if (JSON.stringify(next) !== JSON.stringify(stored)) changed = true;
      merged.push(next);
    } else {
      merged.push(stored);
    }
  }

  for (const bundled of initialBlogPosts) {
    if (!storedBySlug.has(bundled.slug)) {
      merged.push(applyBundledFieldsToPost(bundled));
      changed = true;
    }
  }

  return { posts: merged, changed };
}

// Helper function to merge content from hardcoded posts
export function mergeContentFromHardcoded(posts: BlogPost[]): BlogPost[] {
  return mergeClientBlogPosts(posts).posts;
}

function readAndSyncClientBlogPosts(): BlogPost[] {
  const stored = localStorage.getItem("blogPosts");
  if (!stored) {
    localStorage.setItem("blogPosts", JSON.stringify(initialBlogPosts));
    return initialBlogPosts;
  }

  try {
    const storedPosts: BlogPost[] = JSON.parse(stored);
    const { posts, changed } = mergeClientBlogPosts(storedPosts);
    if (changed) {
      localStorage.setItem("blogPosts", JSON.stringify(posts));
    }
    return posts;
  } catch (error) {
    console.error("Error reading blog posts from localStorage:", error);
    return initialBlogPosts;
  }
}

// Initialize localStorage with initial posts if empty; refresh stale bundled posts
export function initializeBlogPosts() {
  if (typeof window === "undefined") return;
  readAndSyncClientBlogPosts();
}

export function getBlogPosts(): BlogPost[] {
  if (typeof window === "undefined") return initialBlogPosts;
  return readAndSyncClientBlogPosts();
}

export function getBlogPostContent(slug: string): { el: string; en: string } | null {
  if (typeof window === "undefined") return null;

  if (isBundledBlogSlug(slug)) {
    const fromBundle = getBundledContentFromWindow(slug);
    if (fromBundle) return fromBundle;
    const post = getBlogPosts().find((p) => p.slug === slug);
    if (post?.content && (post.content.el || post.content.en)) {
      return post.content;
    }
    return null;
  }

  const post = getBlogPosts().find((p) => p.slug === slug);
  if (post?.content && (post.content.el || post.content.en)) {
    return post.content;
  }

  return null;
}