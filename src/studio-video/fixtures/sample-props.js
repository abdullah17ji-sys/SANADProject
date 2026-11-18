/**
 * Realistic sample VideoProps (one per language) covering every scene type, with silent audio and
 * synthetic word timings, so the Remotion Studio / @remotion/player can preview the engine
 * before any narration exists. Built with the same helpers the real pipeline should use.
 */
import { synthesizeWordTimings } from "../lib/captions.js";
import { recommendedSceneFrames } from "../lib/timing.js";

const FPS = 30;
const TRANSITION_FRAMES = 12;

const BRAND = {
  primaryColor: "#1f5c4a",
  accentColor: "#e8b04b",
  backgroundColor: "#f6f3ec",
  textColor: "#16201c",
  logoUrl: "",
  academyName: "",
  fontFamily: "",
};

const motion = (enter = "fade", emphasis = "none", transition = "fade") => ({
  enter,
  emphasis,
  transition,
});

/** Fills the render-only fields of a storyboard scene from its narration. */
function renderScene(scene, wordsPerSecond) {
  const wordCount = scene.narration.split(/\s+/u).filter(Boolean).length;
  const audioMs = Math.round((wordCount / wordsPerSecond) * 1000);
  return {
    heading: "",
    body: "",
    bullets: [],
    steps: [],
    icon: "",
    durationHintSec: Math.max(2, Math.round(audioMs / 1000)),
    motion: motion(),
    ...scene,
    audioUrl: "",
    durationInFrames: recommendedSceneFrames({
      audioMs,
      fps: FPS,
      transitionFrames: TRANSITION_FRAMES,
    }),
    words: synthesizeWordTimings(scene.narration, audioMs),
  };
}

const CODE_SAMPLE = `// Ask the server for a user, then read the JSON body
const response = await fetch("https://api.example.com/users/42", {
  headers: { Accept: "application/json" },
});

if (!response.ok) {
  throw new Error(\`Request failed: \${response.status}\`);
}

const user = await response.json();
console.log(user.name); // "Sara"`;

const EN_SCENES = [
  {
    id: "s1",
    type: "title",
    heading: "How the Web Works: HTTP Requests",
    body: "What really happens between typing an address and seeing a page.",
    icon: "Globe",
    narration:
      "Welcome! In this lesson we will follow a single web request, from the moment you press enter to the moment the page appears.",
    motion: motion("fade", "pulse", "fade"),
  },
  {
    id: "s2",
    type: "bullets",
    heading: "What you will learn",
    icon: "Target",
    bullets: [
      "How a browser finds a server with DNS",
      "What an HTTP request and response contain",
      "Why HTTPS keeps your data private",
      "How to read status codes like a pro",
    ],
    narration:
      "By the end you will know how a browser finds a server with DNS, what a request and a response contain, why HTTPS keeps your data private, and how to read status codes like a pro.",
    motion: motion("slide-side", "pulse", "slide"),
  },
  {
    id: "s3",
    type: "concept",
    heading: "HTTP is a conversation",
    body: "The client asks with a request, the server answers with a response. Every message has a start line, headers and an optional body.",
    icon: "MessagesSquare",
    narration:
      "Think of HTTP as a polite conversation. The client asks with a request, and the server answers with a response. Every message has a start line, headers, and an optional body.",
    motion: motion("slide-up", "highlight", "fade"),
  },
  {
    id: "s4",
    type: "diagram",
    heading: "The journey of one request",
    diagram: {
      layout: "horizontal",
      nodes: [
        { id: "browser", label: "Browser" },
        { id: "dns", label: "DNS resolver" },
        { id: "server", label: "Web server" },
        { id: "db", label: "Database" },
      ],
      edges: [
        { from: "browser", to: "dns", label: "lookup" },
        { from: "dns", to: "server", label: "IP address" },
        { from: "server", to: "db", label: "query" },
      ],
    },
    narration:
      "First the browser asks a DNS resolver for the server address. With that IP address it contacts the web server, which may query a database before it builds the response.",
    motion: motion("draw", "highlight", "wipe"),
  },
  {
    id: "s5",
    type: "code",
    heading: "A request in a few lines",
    code: { language: "javascript", source: CODE_SAMPLE, highlight: [2, 10] },
    narration:
      "Here is a request in JavaScript. We call fetch with the address and an accept header, check that the response is ok, and then read the JSON body.",
    motion: motion("typewriter", "none", "slide"),
  },
  {
    id: "s6",
    type: "quote",
    heading: "Key idea",
    quote: {
      text: "The Web is more a social creation than a technical one.",
      author: "Tim Berners-Lee",
    },
    narration:
      "As the inventor of the Web, Tim Berners-Lee, put it: the Web is more a social creation than a technical one.",
    motion: motion("fade", "highlight", "fade"),
  },
  {
    id: "s7",
    type: "stat",
    heading: "Speed matters",
    stat: {
      value: 53,
      prefix: "",
      suffix: "%",
      label:
        "of mobile visits are abandoned when a page takes over three seconds to load",
    },
    narration:
      "Speed matters. More than half of mobile visits are abandoned when a page takes over three seconds to load.",
    motion: motion("scale", "pulse", "fade"),
  },
  {
    id: "s8",
    type: "stat",
    heading: "By the numbers",
    stat: {
      value: 1.1,
      prefix: "",
      suffix: "B+",
      label: "websites are online today",
    },
    body: "Every one of them speaks the same protocol.",
    narration:
      "There are more than one point one billion websites online today, and every one of them speaks the same protocol.",
    motion: motion("scale", "none", "fade"),
  },
  {
    id: "s9",
    type: "comparison",
    heading: "HTTP vs HTTPS",
    left: {
      title: "HTTP",
      points: [
        "Plain text on the wire",
        "Anyone on the network can read it",
        "No proof of who answered",
      ],
    },
    right: {
      title: "HTTPS",
      points: [
        "Encrypted with TLS",
        "Private and tamper-proof",
        "Certificate proves the server identity",
      ],
    },
    narration:
      "Compare the two. Plain HTTP travels as plain text, so anyone on the network can read it, with no proof of who answered. HTTPS is encrypted with TLS, private and tamper-proof, and a certificate proves the server identity.",
    motion: motion("slide-side", "highlight", "slide"),
  },
  {
    id: "s10",
    type: "timeline",
    heading: "Step by step",
    steps: [
      { label: "DNS lookup", detail: "Find the server's IP address" },
      { label: "TCP connect", detail: "Open a reliable connection" },
      { label: "TLS handshake", detail: "Agree on encryption keys" },
      { label: "Send request", detail: "Method, path and headers" },
      { label: "Render page", detail: "Parse HTML, load assets" },
    ],
    narration:
      "Let's put it in order. A DNS lookup finds the address. A TCP connect opens the connection. The TLS handshake agrees on keys. We send the request, and finally the browser can render the page.",
    motion: motion("fade", "pulse", "wipe"),
  },
  {
    id: "s11",
    type: "summary",
    heading: "Key takeaways",
    bullets: [
      "DNS turns names into addresses",
      "Requests and responses share one simple format",
      "Status codes tell you what happened",
      "Always prefer HTTPS",
    ],
    narration:
      "To recap: DNS turns names into addresses, requests and responses share one simple format, status codes tell you what happened, and you should always prefer HTTPS.",
    motion: motion("slide-up", "none", "fade"),
  },
  {
    id: "s12",
    type: "outro",
    heading: "Thanks for watching",
    body: "Next, we will build a tiny web server of our own.",
    bullets: ["Start the next lesson"],
    narration:
      "Thanks for watching! In the next lesson we will build a tiny web server of our own. See you there.",
    motion: motion("scale", "pulse", "fade"),
  },
];

const AR_CODE_SAMPLE = `// اطلب بيانات مستخدم من الخادم ثم اقرأ النتيجة
const response = await fetch("https://api.example.com/users/42", {
  headers: { Accept: "application/json" },
});

if (!response.ok) {
  throw new Error(\`Request failed: \${response.status}\`);
}

const user = await response.json();
console.log(user.name); // "سارة"`;

const AR_SCENES = [
  {
    id: "s1",
    type: "title",
    heading: "كيف يعمل الويب: طلبات HTTP",
    body: "ما الذي يحدث فعلًا بين كتابة العنوان وظهور الصفحة؟",
    icon: "Globe",
    narration:
      "أهلًا بكم! في هذا الدرس سنتتبع طلبًا واحدًا على الويب، من لحظة الضغط على زر الإدخال حتى ظهور الصفحة أمامك.",
    motion: motion("fade", "pulse", "fade"),
  },
  {
    id: "s2",
    type: "bullets",
    heading: "ماذا ستتعلم في هذا الدرس",
    icon: "Target",
    bullets: [
      "كيف يجد المتصفح الخادم عبر نظام DNS",
      "مكونات طلب HTTP والاستجابة",
      "لماذا يحمي HTTPS خصوصية بياناتك",
      "كيف تقرأ رموز الحالة باحتراف",
    ],
    narration:
      "في نهاية الدرس ستعرف كيف يجد المتصفح الخادم عبر نظام DNS، ومكونات الطلب والاستجابة، ولماذا يحمي HTTPS خصوصية بياناتك، وكيف تقرأ رموز الحالة باحتراف.",
    motion: motion("slide-side", "pulse", "slide"),
  },
  {
    id: "s3",
    type: "concept",
    heading: "بروتوكول HTTP محادثة",
    body: "يسأل العميل بطلب، ويجيب الخادم باستجابة. ولكل رسالة سطر بداية وترويسات ومحتوى اختياري.",
    icon: "MessagesSquare",
    narration:
      "تخيّل بروتوكول HTTP محادثة مهذبة. يسأل العميل بطلب، ويجيب الخادم باستجابة. ولكل رسالة سطر بداية وترويسات ومحتوى اختياري.",
    motion: motion("slide-up", "highlight", "fade"),
  },
  {
    id: "s4",
    type: "diagram",
    heading: "رحلة طلب واحد",
    diagram: {
      layout: "horizontal",
      nodes: [
        { id: "browser", label: "المتصفح" },
        { id: "dns", label: "خادم DNS" },
        { id: "server", label: "خادم الويب" },
        { id: "db", label: "قاعدة البيانات" },
      ],
      edges: [
        { from: "browser", to: "dns", label: "استعلام" },
        { from: "dns", to: "server", label: "عنوان IP" },
        { from: "server", to: "db", label: "استعلام" },
      ],
    },
    narration:
      "أولًا يسأل المتصفح خادم DNS عن عنوان الخادم. وبعد معرفة عنوان IP يتصل بخادم الويب، الذي قد يستعلم من قاعدة البيانات قبل أن يجهّز الاستجابة.",
    motion: motion("draw", "highlight", "wipe"),
  },
  {
    id: "s5",
    type: "code",
    heading: "طلب في بضعة أسطر",
    code: {
      language: "javascript",
      source: AR_CODE_SAMPLE,
      highlight: [2, 10],
    },
    narration:
      "هذا طلب مكتوب بلغة جافاسكربت. نستدعي الدالة fetch مع العنوان وترويسة القبول، ونتأكد من نجاح الاستجابة، ثم نقرأ محتوى JSON.",
    motion: motion("typewriter", "none", "slide"),
  },
  {
    id: "s6",
    type: "quote",
    heading: "فكرة محورية",
    quote: {
      text: "الويب إبداع اجتماعي أكثر منه إبداعًا تقنيًا.",
      author: "تيم بيرنرز-لي",
    },
    narration:
      "وكما قال مخترع الويب تيم بيرنرز-لي: الويب إبداع اجتماعي أكثر منه إبداعًا تقنيًا.",
    motion: motion("fade", "highlight", "fade"),
  },
  {
    id: "s7",
    type: "stat",
    heading: "السرعة مهمة",
    stat: {
      value: 53,
      prefix: "",
      suffix: "%",
      label:
        "من زيارات الجوال تُترك إذا استغرق تحميل الصفحة أكثر من ثلاث ثوانٍ",
    },
    narration:
      "السرعة مهمة. أكثر من نصف زيارات الجوال تُترك إذا استغرق تحميل الصفحة أكثر من ثلاث ثوانٍ.",
    motion: motion("scale", "pulse", "fade"),
  },
  {
    id: "s8",
    type: "stat",
    heading: "بالأرقام",
    stat: {
      value: 1.1,
      prefix: "+",
      suffix: " مليار",
      label: "موقع إلكتروني على الإنترنت اليوم",
    },
    body: "وكلها تتحدث البروتوكول نفسه.",
    narration:
      "يوجد اليوم أكثر من مليار ومئة مليون موقع على الإنترنت، وكلها تتحدث البروتوكول نفسه.",
    motion: motion("scale", "none", "fade"),
  },
  {
    id: "s9",
    type: "comparison",
    heading: "مقارنة بين HTTP و HTTPS",
    left: {
      title: "HTTP",
      points: [
        "نص مكشوف أثناء النقل",
        "يمكن لأي طرف على الشبكة قراءته",
        "لا دليل على هوية من يجيب",
      ],
    },
    right: {
      title: "HTTPS",
      points: [
        "مشفّر باستخدام TLS",
        "خاص ومحمي من التلاعب",
        "الشهادة تثبت هوية الخادم",
      ],
    },
    narration:
      "لنقارن بينهما. ينتقل HTTP نصًا مكشوفًا، فيمكن لأي طرف على الشبكة قراءته، ولا دليل على هوية من يجيب. أما HTTPS فمشفّر باستخدام TLS، خاص ومحمي من التلاعب، والشهادة تثبت هوية الخادم.",
    motion: motion("slide-side", "highlight", "slide"),
  },
  {
    id: "s10",
    type: "timeline",
    heading: "خطوة بخطوة",
    steps: [
      { label: "استعلام DNS", detail: "معرفة عنوان IP للخادم" },
      { label: "اتصال TCP", detail: "فتح اتصال موثوق" },
      { label: "مصافحة TLS", detail: "الاتفاق على مفاتيح التشفير" },
      { label: "إرسال الطلب", detail: "الطريقة والمسار والترويسات" },
      { label: "عرض الصفحة", detail: "تحليل HTML وتحميل الملفات" },
    ],
    narration:
      "لنرتب الخطوات. استعلام DNS يحدد العنوان، ثم اتصال TCP يفتح القناة، ثم مصافحة TLS تتفق على المفاتيح، بعدها إرسال الطلب، وأخيرًا عرض الصفحة في المتصفح.",
    motion: motion("fade", "pulse", "wipe"),
  },
  {
    id: "s11",
    type: "summary",
    heading: "أهم النقاط",
    bullets: [
      "نظام DNS يحوّل الأسماء إلى عناوين",
      "للطلب والاستجابة صيغة بسيطة واحدة",
      "رموز الحالة تخبرك بما حدث",
      "فضّل HTTPS دائمًا",
    ],
    narration:
      "للتلخيص: نظام DNS يحوّل الأسماء إلى عناوين، وللطلب والاستجابة صيغة بسيطة واحدة، ورموز الحالة تخبرك بما حدث، وفضّل HTTPS دائمًا.",
    motion: motion("slide-up", "none", "fade"),
  },
  {
    id: "s12",
    type: "outro",
    heading: "شكرًا لمتابعتكم",
    body: "في الدرس القادم سنبني خادم ويب صغيرًا بأنفسنا.",
    bullets: ["ابدأ الدرس التالي"],
    narration:
      "شكرًا لمتابعتكم! في الدرس القادم سنبني خادم ويب صغيرًا بأنفسنا. نراكم هناك.",
    motion: motion("scale", "pulse", "fade"),
  },
];

function buildProps({ title, language, academyName, scenes, wordsPerSecond }) {
  return {
    title,
    language,
    direction: language === "ar" ? "rtl" : "ltr",
    brand: { ...BRAND, academyName },
    fps: FPS,
    width: 1920,
    height: 1080,
    captions: true,
    transitionFrames: TRANSITION_FRAMES,
    scenes: scenes.map((s) => renderScene(s, wordsPerSecond)),
  };
}

export const sampleVideoProps = {
  en: buildProps({
    title: "How the Web Works: HTTP Requests",
    language: "en",
    academyName: "SANAD Academy",
    scenes: EN_SCENES,
    wordsPerSecond: 2.6,
  }),
  ar: buildProps({
    title: "كيف يعمل الويب: طلبات HTTP",
    language: "ar",
    academyName: "أكاديمية سند",
    scenes: AR_SCENES,
    wordsPerSecond: 2.1,
  }),
};

/** Sample props for a language ("en" | "ar"), falling back to English. */
export function getSampleVideoProps(language = "en") {
  return sampleVideoProps[language] ?? sampleVideoProps.en;
}
