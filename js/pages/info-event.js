import {
  CONFIG,
  FetchError,
  getSafeUrl,
  safeDate,
  parseCSV,
  createIcon,
  createState,
  fetchWithTimeout,
  describeError,
} from "../utils.js";
import { openModal, revealElement } from "../shared.js";

/* ------------------------------------------------------------------ *
 * Konfigurasi tab dan filter
 * ------------------------------------------------------------------ */

const TABS = [
  {
    id: "lomba",
    label: "Lomba",
    icon: "fa-solid fa-trophy",
    noun: "lomba",
    heading: "Eksplorasi Lomba",
    detailTitle: "Detail Lomba",
    detailText: "Informasi lengkap lomba yang dipilih.",
    typeLabel: "Kategori",
  },
  {
    id: "seminar",
    label: "Seminar",
    icon: "fa-solid fa-chalkboard-user",
    noun: "seminar",
    heading: "Eksplorasi Seminar",
    detailTitle: "Detail Seminar",
    detailText: "Informasi lengkap seminar yang dipilih.",
    typeLabel: "Jenis",
  },
  {
    id: "sertifikasi",
    label: "Sertifikasi",
    icon: "fa-solid fa-award",
    noun: "sertifikasi",
    heading: "Eksplorasi Sertifikasi",
    detailTitle: "Detail Sertifikasi",
    detailText: "Informasi lengkap sertifikasi yang dipilih.",
    typeLabel: "Jenis",
  },
  {
    id: "lainnya",
    label: "Lainnya",
    icon: "fa-solid fa-layer-group",
    noun: "kegiatan",
    heading: "Kegiatan Lainnya",
    detailTitle: "Detail Kegiatan",
    detailText: "Informasi lengkap kegiatan yang dipilih.",
    typeLabel: "Jenis",
  },
];

const STATUS_CHIPS = [
  { value: "", label: "Semua", icon: "fa-solid fa-layer-group", tone: "" },
  { value: "Buka", label: "Buka", icon: "fa-solid fa-circle-check", tone: "open" },
  {
    value: "Segera Berakhir",
    label: "Segera Berakhir",
    icon: "fa-solid fa-bell",
    tone: "ending",
  },
  {
    value: "Sudah Lewat",
    label: "Sudah Lewat",
    icon: "fa-solid fa-clock-rotate-left",
    tone: "expired",
  },
];

// Nama kolom Google Sheets yang dikenali (huruf kecil, tanpa spasi/simbol).
// Urutan bidang = prioritas: satu kolom hanya dipakai untuk satu bidang.
const EVENT_COLUMNS = {
  title: [
    "judul",
    "judulkegiatan",
    "judulevent",
    "namakegiatan",
    "namaevent",
    "namaacara",
    "judulacara",
    "acara",
    "kegiatan",
    "event",
    "nama",
    "title",
  ],
  type: [
    "jenis",
    "jeniskegiatan",
    "jenisevent",
    "kategori",
    "kategorikegiatan",
    "tipe",
    "type",
    "category",
  ],
  tab: ["tab", "halaman", "tabinfo", "tampilkandi"],
  organizer: ["penyelenggara", "organizer", "pelaksana", "panitia"],
  poster: ["poster", "gambar", "image", "thumbnail", "foto"],
  eventDate: [
    "tanggalpelaksanaan",
    "tanggalkegiatan",
    "tanggalacara",
    "tanggalevent",
    "tanggalmulai",
    "waktupelaksanaan",
    "pelaksanaan",
    "tanggal",
    "date",
    "eventdate",
  ],
  eventEnd: [
    "tanggalselesai",
    "tanggalakhir",
    "tanggalberakhir",
    "selesai",
    "sampai",
    "hingga",
    "enddate",
  ],
  deadline: [
    "deadline",
    "deadlinependaftaran",
    "bataspendaftaran",
    "batasakhirpendaftaran",
    "batasdaftar",
    "penutupanpendaftaran",
    "batasregistrasi",
    "tanggalpenutupan",
    "tanggaldeadline",
    "batas",
  ],
  location: ["lokasi", "tempat", "platform", "format", "mode", "location"],
  fee: ["biaya", "fee", "harga", "htm"],
  certificate: ["sertifikat", "fasilitas", "benefit", "certificate"],
  description: ["deskripsi", "keterangan", "description", "detail", "tema"],
  registerLink: [
    "linkpendaftaran",
    "linkdaftar",
    "linkregistrasi",
    "registrasi",
    "pendaftaran",
    "daftar",
    "registration",
    "link",
  ],
  infoLink: [
    "linkinfo",
    "linkinformasi",
    "informasi",
    "guidebook",
    "info",
    "sumber",
  ],
};

const FIELD_LABELS = {
  title: "Judul",
  type: "Jenis/Kategori",
  tab: "Tab",
  organizer: "Penyelenggara",
  poster: "Poster",
  eventDate: "Tanggal pelaksanaan",
  eventEnd: "Tanggal selesai",
  deadline: "Deadline pendaftaran",
  location: "Lokasi",
  fee: "Biaya",
  certificate: "Sertifikat/Fasilitas",
  description: "Deskripsi",
  registerLink: "Link pendaftaran",
  infoLink: "Link informasi",
};
// Kolom yang sangat disarankan; jika tidak ada, admin diberi tahu lewat console.
const RECOMMENDED_FIELDS = ["type", "eventDate", "deadline"];
const ENDING_DAYS = 7;
const DAY_MS = 86400000;

/* ------------------------------------------------------------------ *
 * Pemetaan data
 * ------------------------------------------------------------------ */

function normalizeColumnName(value) {
  return String(value ?? "")
    .replace(/^\uFEFF/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

// Menentukan tab untuk baris dari sheet "Info Kegiatan".
function routeEventTab(item) {
  const type = item.type.toLowerCase();
  if (/sertifikasi|sertifikat|certif|brevet|lisensi/.test(`${type} ${item.title.toLowerCase()}`)) {
    return "sertifikasi";
  }
  if (
    !type ||
    /seminar|webinar|talk|kuliah umum|diskusi|konferensi|simposium/.test(type)
  ) {
    return "seminar";
  }
  return "lainnya";
}

// Nilai kolom "tab" yang diketik admin -> id tab. Nilai asing diabaikan.
function normalizeTabValue(value) {
  const text = String(value ?? "")
    .trim()
    .toLowerCase();
  if (!text) return "";
  if (/^(seminar|webinar)$/.test(text)) return "seminar";
  if (/^(sertifikasi|sertifikat)$/.test(text)) return "sertifikasi";
  if (/^(lainnya|lain|lain-lain|kegiatan lain|kegiatan lainnya)$/.test(text)) {
    return "lainnya";
  }
  return "";
}

// Laporan untuk admin (muncul di console browser) agar mudah memperbaiki sheet.
function reportSheetColumns(rawHeaders, index) {
  const names = rawHeaders.map((header) =>
    String(header ?? "")
      .replace(/^\uFEFF/, "")
      .trim(),
  );
  const usedPositions = new Set(Object.values(index));
  const ignored = names.filter((name, i) => name && !usedPositions.has(i));
  const missing = Object.keys(EVENT_COLUMNS).filter((f) => index[f] === undefined);
  const lines = ["Info Event: pemetaan kolom Google Sheets"];
  Object.entries(index).forEach(([field, position]) =>
    lines.push(`  OK       ${FIELD_LABELS[field]} <- kolom "${names[position]}"`),
  );
  if (index.title === undefined) {
    lines.push(
      `  GAGAL    Kolom judul tidak ditemukan. Beri nama salah satu kolom: ${EVENT_COLUMNS.title
        .slice(0, 4)
        .join(", ")}`,
    );
  }
  missing
    .filter((f) => RECOMMENDED_FIELDS.includes(f))
    .forEach((field) =>
      lines.push(
        `  KOSONG   ${FIELD_LABELS[field]} belum ada. Nama kolom yang dikenali: ${EVENT_COLUMNS[field]
          .slice(0, 4)
          .join(", ")}`,
      ),
    );
  if (ignored.length) {
    lines.push(`  DIABAIKAN Kolom tidak dikenali: ${ignored.join(", ")}`);
  }
  const message = lines.join("\n");
  if (index.title === undefined) console.warn(message);
  else if (ignored.length || RECOMMENDED_FIELDS.some((f) => index[f] === undefined)) {
    console.info(message);
  }
}

/* ---------- rentang tanggal pelaksanaan ---------- */

const RANGE_SEP = "(?:-|–|—|s\\/d|s\\.d\\.?|sd|sampai(?:\\s+dengan)?|hingga)";
const RANGE_SAME_MONTH = new RegExp(
  `^(\\d{1,2})\\s*${RANGE_SEP}\\s*(\\d{1,2})\\s+([a-z]+)\\.?\\s+(\\d{4})$`,
);
const RANGE_TWO_MONTHS = new RegExp(
  `^(\\d{1,2})\\s+([a-z]+)\\.?\\s*${RANGE_SEP}\\s*(\\d{1,2})\\s+([a-z]+)\\.?\\s+(\\d{4})$`,
);
const RANGE_FULL_DATES = new RegExp(`\\s+${RANGE_SEP}\\s+`);

function parseDateRange(value) {
  const text = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  if (!text) return null;
  let match = text.match(RANGE_SAME_MONTH);
  if (match) {
    const [, d1, d2, month, year] = match;
    const start = safeDate(`${d1} ${month} ${year}`);
    const end = safeDate(`${d2} ${month} ${year}`);
    return start && end && end >= start ? { start, end } : null;
  }
  match = text.match(RANGE_TWO_MONTHS);
  if (match) {
    const [, d1, m1, d2, m2, year] = match;
    const end = safeDate(`${d2} ${m2} ${year}`);
    let start = safeDate(`${d1} ${m1} ${year}`);
    if (start && end && start > end) {
      start = safeDate(`${d1} ${m1} ${Number(year) - 1}`);
    }
    return start && end && end >= start ? { start, end } : null;
  }
  const parts = text.split(RANGE_FULL_DATES);
  if (parts.length === 2) {
    const start = safeDate(parts[0]);
    const end = safeDate(parts[1]);
    if (start && end && end >= start) return { start, end };
  }
  return null;
}

// Parser tanggal lama memakai Date bawaan browser sebagai cadangan, yang bisa salah
// menafsirkan teks seperti "18-25 November 2026" menjadi tahun 2025. Tanggal acara
// hanya dipercaya jika tahunnya masuk akal (+/- 5 tahun dari sekarang).
function plausibleDate(date) {
  if (!date) return null;
  return Math.abs(date.getFullYear() - new Date().getFullYear()) <= 5 ? date : null;
}

// Mengubah isi kolom tanggal pelaksanaan (+ kolom tanggal selesai opsional)
// menjadi {start, end}. Tanggal yang tidak terbaca menghasilkan null.
function parseEventDates(rawStart, rawEnd) {
  let start = null;
  let end = null;
  // Pola rentang dicoba lebih dulu agar tidak salah dibaca sebagai satu tanggal.
  const range = parseDateRange(rawStart);
  if (range) {
    start = plausibleDate(range.start);
    end = start ? plausibleDate(range.end) : null;
  } else {
    start = plausibleDate(safeDate(rawStart));
  }
  const endFromColumn = plausibleDate(safeDate(rawEnd));
  if (start && endFromColumn && endFromColumn >= start) end = endFromColumn;
  if (start && end && end.getTime() === start.getTime()) end = null;
  return { start, end };
}

function mapCompetitions(data) {
  if (!Array.isArray(data))
    throw new FetchError("format", "Data lomba bukan berupa daftar.");
  return data
    .filter((item) => item && typeof item === "object")
    .map((item, index) => ({
      kind: "lomba",
      tab: "lomba",
      key: `lomba-${item.id ?? index}`,
      title: String(item.title ?? ""),
      type: String(item.category ?? ""),
      poster: String(item.poster ?? ""),
      deadline: String(item.deadline ?? ""),
      organizer: String(item.organizer ?? ""),
      fee: String(item.fee ?? ""),
      scale: String(item.scale ?? ""),
      theme: String(item.theme ?? ""),
      timeline: String(item.timeline ?? ""),
      infoLinks: String(item.infoLinks ?? ""),
      eventDate: "",
      start: null,
      end: null,
      location: "",
    }));
}

function mapEventRows(rows) {
  if (!rows.length) return [];
  const headers = rows[0].map(normalizeColumnName);
  const used = new Set();
  const index = {};
  Object.entries(EVENT_COLUMNS).forEach(([field, aliases]) => {
    for (const alias of aliases) {
      const position = headers.findIndex(
        (header, i) => header === alias && !used.has(i),
      );
      if (position !== -1) {
        index[field] = position;
        used.add(position);
        return;
      }
    }
  });
  reportSheetColumns(rows[0], index);
  if (index.title === undefined) {
    throw new FetchError(
      "format",
      "Kolom judul kegiatan tidak ditemukan pada sumber data.",
    );
  }
  const cell = (row, field) =>
    index[field] === undefined ? "" : String(row[index[field]] ?? "").trim();
  return rows
    .slice(1)
    .map((row, position) => {
      const eventDate = cell(row, "eventDate");
      const { start, end } = parseEventDates(eventDate, cell(row, "eventEnd"));
      const item = {
        kind: "event",
        key: `event-${position}`,
        title: cell(row, "title"),
        type: cell(row, "type"),
        organizer: cell(row, "organizer"),
        poster: cell(row, "poster"),
        eventDate,
        start,
        end,
        deadline: cell(row, "deadline"),
        location: cell(row, "location"),
        fee: cell(row, "fee"),
        certificate: cell(row, "certificate"),
        description: cell(row, "description"),
        registerLink: cell(row, "registerLink"),
        infoLink: cell(row, "infoLink"),
      };
      item.tab = normalizeTabValue(cell(row, "tab")) || routeEventTab(item);
      return item;
    })
    .filter((item) => item.title);
}

/* ------------------------------------------------------------------ *
 * Tanggal dan status deadline
 * ------------------------------------------------------------------ */

function startOfToday() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}

function daysFromToday(date) {
  const target = new Date(date.getTime());
  target.setHours(0, 0, 0, 0);
  return Math.round((target - startOfToday()) / DAY_MS);
}

// Batas pendaftaran = deadline; jika kosong, memakai tanggal pelaksanaan.
function closingDate(item) {
  return safeDate(item.deadline) || item.start || null;
}

function periodDate(item) {
  return item.start || safeDate(item.deadline);
}

function monthKey(item) {
  const date = periodDate(item);
  if (!date) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(key) {
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("id-ID", {
    month: "short",
    year: "numeric",
  });
}

function eventStatus(item) {
  const closing = closingDate(item);
  // Acara berentang baru "lewat" setelah hari terakhirnya.
  const lastDay = item.end || item.start;
  const eventPassed = lastDay ? daysFromToday(lastDay) < 0 : false;
  if (!closing && !eventPassed) {
    return { label: "Buka", className: "open", expired: false, days: null };
  }
  const days = closing ? daysFromToday(closing) : -1;
  if (days < 0 || eventPassed) {
    return { label: "Sudah Lewat", className: "expired", expired: true, days };
  }
  if (days <= ENDING_DAYS) {
    return { label: "Segera Berakhir", className: "ending", expired: false, days };
  }
  return { label: "Buka", className: "open", expired: false, days };
}

function countdownText(days) {
  if (days === 0) return "Hari ini terakhir!";
  if (days === 1) return "Besok terakhir!";
  return `Sisa ${days} hari`;
}

function formatDate(value, options = {}) {
  const date = safeDate(value);
  if (!date) return value || "-";
  return date.toLocaleDateString("id-ID", options);
}

function formatRange(start, end, month) {
  const monthName = (date) => date.toLocaleDateString("id-ID", { month });
  const sameYear = start.getFullYear() === end.getFullYear();
  if (sameYear && start.getMonth() === end.getMonth()) {
    return `${start.getDate()}–${end.getDate()} ${monthName(end)} ${end.getFullYear()}`;
  }
  if (sameYear) {
    return `${start.getDate()} ${monthName(start)} – ${end.getDate()} ${monthName(end)} ${end.getFullYear()}`;
  }
  const full = { day: "numeric", month, year: "numeric" };
  return `${formatDate(start, full)} – ${formatDate(end, full)}`;
}

function formatEventDate(item, { long = false } = {}) {
  if (!item.start) return item.eventDate || "-";
  if (item.end) return formatRange(item.start, item.end, long ? "long" : "short");
  return formatDate(
    item.start,
    long
      ? { weekday: "long", day: "numeric", month: "long", year: "numeric" }
      : { day: "numeric", month: "short", year: "numeric" },
  );
}

function splitTypes(item) {
  return item.type
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

/* ------------------------------------------------------------------ *
 * Utilitas DOM
 * ------------------------------------------------------------------ */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(className, label, iconName) {
  const node = el("button", className);
  node.type = "button";
  if (iconName) node.append(createIcon(iconName));
  if (label !== undefined) node.append(document.createTextNode(label));
  return node;
}

// Tautan di teks bebas (link informasi/guidebook), hanya domain yang diizinkan.
function appendLinkified(container, value) {
  const text = String(value || "").trim();
  if (!text || text === "undefined") {
    container.textContent = "-";
    return;
  }
  const urlRegex =
    /(?:https?:\/\/)?(?:www\.)?[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{2,6}\b(?:[-a-zA-Z0-9()@:%_+.~#?&/=]*)/gi;
  let cursor = 0;
  let hasLink = false;
  text.replace(urlRegex, (match, offset) => {
    if (offset > cursor) {
      container.append(document.createTextNode(text.slice(cursor, offset)));
    }
    const href = /^https?:\/\//i.test(match) ? match : `https://${match}`;
    const safeHref = getSafeUrl(href);
    if (safeHref) {
      const link = document.createElement("a");
      link.href = safeHref;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = match;
      container.append(link);
      hasLink = true;
    } else {
      container.append(document.createTextNode(match));
    }
    cursor = offset + match.length;
    return match;
  });
  if (cursor < text.length) {
    container.append(document.createTextNode(text.slice(cursor)));
  }
  if (!container.childNodes.length || !hasLink) container.textContent = text;
}

/* ------------------------------------------------------------------ *
 * Halaman
 * ------------------------------------------------------------------ */

export function initEvents() {
  const grid = document.querySelector("#events-grid");
  if (!grid) return;
  const tabsEl = document.querySelector("#event-tabs");
  const panel = document.querySelector("#event-panel");
  const search = document.querySelector("#event-search");
  const searchClear = document.querySelector("#search-clear");
  const sort = document.querySelector("#event-sort");
  const heading = document.querySelector("#event-heading");
  const count = document.querySelector("#event-count");
  const pagination = document.querySelector("#event-pagination");
  const statusChipsEl = document.querySelector("#status-chips");
  const activeFiltersEl = document.querySelector("#active-filters");
  const filterOpen = document.querySelector("#filter-open");
  const filterBadge = document.querySelector("#filter-badge");
  const sheet = document.querySelector("#filter-sheet");
  const sheetTitle = document.querySelector("#filter-sheet-title");
  const sheetSub = document.querySelector("#filter-sheet-sub");
  const sheetBody = document.querySelector("#filter-sheet-body");
  const sheetApply = document.querySelector("#sheet-apply");
  const sheetReset = document.querySelector("#sheet-reset");
  const detailModal = document.querySelector("#event-modal");
  const modalTitle = document.querySelector("#event-modal-title");
  const modalText = document.querySelector("#event-modal-description");
  const modalBody = document.querySelector("#event-modal-body");

  const sources = {
    lomba: {
      status: "idle",
      items: [],
      error: null,
      configured: () => true,
      load: async () =>
        mapCompetitions(await fetchWithTimeout(CONFIG.competitionUrl, "json")),
    },
    events: {
      status: "idle",
      items: [],
      error: null,
      configured: () => Boolean(CONFIG.eventUrl?.trim()),
      load: async () =>
        mapEventRows(parseCSV(await fetchWithTimeout(CONFIG.eventUrl, "text"))),
    },
  };
  const sourceKeyFor = (tabId) => (tabId === "lomba" ? "lomba" : "events");

  const views = Object.fromEntries(
    TABS.map((tab) => [
      tab.id,
      {
        query: "",
        status: "",
        types: new Set(),
        months: new Set(),
        sort: "asc",
        page: 1,
      },
    ]),
  );

  const tabById = (id) => TABS.find((tab) => tab.id === id) || TABS[0];
  const hashTab = () => {
    let id = window.location.hash.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      return null;
    }
    return TABS.some((tab) => tab.id === id) ? id : null;
  };
  let currentTab = hashTab() || "lomba";
  const currentView = () => views[currentTab];

  function tabItems(tabId) {
    const source = sources[sourceKeyFor(tabId)];
    return tabId === "lomba"
      ? source.items
      : source.items.filter((item) => item.tab === tabId);
  }

  /* ---------- penyaringan ---------- */

  function matches(item, view, { ignoreStatus = false } = {}) {
    const query = view.query.trim().toLowerCase();
    if (
      query &&
      !`${item.title} ${item.organizer} ${item.type}`
        .toLowerCase()
        .includes(query)
    ) {
      return false;
    }
    if (view.types.size && !splitTypes(item).some((v) => view.types.has(v))) {
      return false;
    }
    if (view.months.size && !view.months.has(monthKey(item))) return false;
    if (
      !ignoreStatus &&
      view.status &&
      eventStatus(item).label !== view.status
    ) {
      return false;
    }
    return true;
  }

  function compareItems(a, b, direction) {
    const aStatus = eventStatus(a);
    const bStatus = eventStatus(b);
    if (aStatus.expired && !bStatus.expired) return 1;
    if (!aStatus.expired && bStatus.expired) return -1;
    const aDate = closingDate(a)?.getTime() ?? null;
    const bDate = closingDate(b)?.getTime() ?? null;
    if (aDate === null && bDate === null) return 0;
    if (aDate === null) return 1;
    if (bDate === null) return -1;
    return direction === "asc" ? aDate - bDate : bDate - aDate;
  }

  function filteredItems(tabId = currentTab) {
    const view = views[tabId];
    return tabItems(tabId)
      .filter((item) => matches(item, view))
      .sort((a, b) => compareItems(a, b, view.sort));
  }

  const activeFilterCount = (view) => view.types.size + view.months.size;
  const hasAnyFilter = (view) =>
    Boolean(view.query.trim()) || Boolean(view.status) || activeFilterCount(view) > 0;

  function typeOptions(tabId) {
    const counts = new Map();
    tabItems(tabId).forEach((item) =>
      splitTypes(item).forEach((type) =>
        counts.set(type, (counts.get(type) || 0) + 1),
      ),
    );
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], "id"));
  }

  function monthOptions(tabId) {
    const counts = new Map();
    tabItems(tabId).forEach((item) => {
      const key = monthKey(item);
      if (key) counts.set(key, (counts.get(key) || 0) + 1);
    });
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }

  /* ---------- tab ---------- */

  const tabButtons = new Map();

  function buildTabs() {
    TABS.forEach((tab) => {
      const tabButton = el("button", "event-tab");
      tabButton.type = "button";
      tabButton.id = `event-tab-${tab.id}`;
      tabButton.dataset.tab = tab.id;
      tabButton.setAttribute("role", "tab");
      tabButton.setAttribute("aria-controls", "event-panel");
      tabButton.append(
        createIcon(`${tab.icon} tab-icon`),
        el("span", "tab-label", tab.label),
      );
      tabButton.addEventListener("click", () => setTab(tab.id));
      tabButton.addEventListener("keydown", (event) => {
        const visible = TABS.filter((t) => !tabButtons.get(t.id).button.hidden);
        const position = visible.findIndex((t) => t.id === tab.id);
        let target = null;
        if (event.key === "ArrowRight") target = visible[(position + 1) % visible.length];
        if (event.key === "ArrowLeft")
          target = visible[(position - 1 + visible.length) % visible.length];
        if (event.key === "Home") target = visible[0];
        if (event.key === "End") target = visible[visible.length - 1];
        if (!target) return;
        event.preventDefault();
        setTab(target.id);
        tabButtons.get(target.id).button.focus();
      });
      tabsEl.append(tabButton);
      tabButtons.set(tab.id, { button: tabButton });
    });
  }

  function syncTabs() {
    TABS.forEach((tab) => {
      const refs = tabButtons.get(tab.id);
      const source = sources[sourceKeyFor(tab.id)];
      const items = tabItems(tab.id);
      const ready = source.status === "ready";
      const hidden =
        tab.id === "lainnya" &&
        !(ready && items.length) &&
        !(tab.id === currentTab && source.status !== "ready");
      refs.button.hidden = hidden;
      const selected = tab.id === currentTab;
      refs.button.setAttribute("aria-selected", String(selected));
      refs.button.tabIndex = selected ? 0 : -1;
    });
    const hiddenSelected = tabButtons.get(currentTab).button.hidden;
    if (hiddenSelected) {
      currentTab = "lomba";
      syncTabs();
      setTab("lomba");
    }
  }

  function setTab(id, { updateHash = true } = {}) {
    if (!TABS.some((tab) => tab.id === id)) return;
    currentTab = id;
    if (updateHash && window.location.hash.slice(1) !== id) {
      try {
        window.history.replaceState(null, "", `#${id}`);
      } catch {
        /* abaikan: lingkungan tanpa History API */
      }
    }
    panel.setAttribute("aria-labelledby", `event-tab-${id}`);
    render();
  }

  /* ---------- komponen filter ---------- */

  const chipRefs = new Map();

  function buildStatusChips() {
    STATUS_CHIPS.forEach((chip) => {
      const node = button(
        `chip chip-status${chip.tone ? ` chip--${chip.tone}` : ""}`,
        undefined,
        chip.icon,
      );
      const label = el("span", "chip-label", chip.label);
      const chipCount = el("span", "chip-count", "0");
      node.append(label, chipCount);
      node.setAttribute("aria-pressed", "false");
      node.addEventListener("click", () => {
        const view = currentView();
        view.status = view.status === chip.value ? "" : chip.value;
        view.page = 1;
        render();
      });
      statusChipsEl.append(node);
      chipRefs.set(chip.value, { node, count: chipCount });
    });
  }

  function renderStatusChips(items, ready) {
    const view = currentView();
    const counts = { "": 0, Buka: 0, "Segera Berakhir": 0, "Sudah Lewat": 0 };
    items
      .filter((item) => matches(item, view, { ignoreStatus: true }))
      .forEach((item) => {
        counts[""] += 1;
        counts[eventStatus(item).label] += 1;
      });
    STATUS_CHIPS.forEach((chip) => {
      const refs = chipRefs.get(chip.value);
      refs.node.setAttribute(
        "aria-pressed",
        String(view.status === chip.value),
      );
      refs.count.hidden = !ready;
      refs.count.textContent = String(counts[chip.value]);
    });
  }

  function renderActiveFilters() {
    const view = currentView();
    activeFiltersEl.replaceChildren();
    const entries = [
      ...[...view.types].map((value) => ({ kind: "types", value, label: value })),
      ...[...view.months].map((value) => ({
        kind: "months",
        value,
        label: monthLabel(value),
      })),
    ];
    activeFiltersEl.hidden = entries.length === 0;
    if (!entries.length) return;
    entries.forEach((entry) => {
      const chip = button(
        "chip chip--removable",
        entry.label,
        entry.kind === "types" ? "fa-solid fa-tag" : "fa-solid fa-calendar-days",
      );
      chip.setAttribute("aria-label", `Hapus filter ${entry.label}`);
      chip.append(createIcon("fa-solid fa-xmark chip-remove"));
      chip.addEventListener("click", () => {
        view[entry.kind].delete(entry.value);
        view.page = 1;
        render();
        (
          activeFiltersEl.querySelector(".chip") || filterOpen
        ).focus();
      });
      activeFiltersEl.append(chip);
    });
    const reset = button("link-reset", "Hapus filter");
    reset.addEventListener("click", () => {
      view.types.clear();
      view.months.clear();
      view.page = 1;
      render();
      filterOpen.focus();
    });
    activeFiltersEl.append(reset);
  }

  function updateSheetApply() {
    const total = filteredItems().length;
    const tab = tabById(currentTab);
    sheetApply.textContent = total
      ? `Lihat ${total} ${tab.noun}`
      : "Tidak ada hasil";
    sheetReset.disabled = activeFilterCount(currentView()) === 0;
  }

  function createSheetSection(title, iconName, options, set) {
    const section = el("section", "sheet-section");
    const heading = el("h3", "sheet-heading");
    heading.append(createIcon(iconName), document.createTextNode(title));
    const list = el("div", "chip-grid");
    options.forEach(([value, label, total]) => {
      const chip = button("chip chip-option", undefined);
      chip.append(
        el("span", "chip-label", label),
        el("span", "chip-count", String(total)),
      );
      chip.setAttribute("aria-pressed", String(set.has(value)));
      chip.addEventListener("click", () => {
        if (set.has(value)) set.delete(value);
        else set.add(value);
        currentView().page = 1;
        chip.setAttribute("aria-pressed", String(set.has(value)));
        render();
        updateSheetApply();
      });
      list.append(chip);
    });
    section.append(heading, list);
    return section;
  }

  function buildSheet() {
    const tab = tabById(currentTab);
    const view = currentView();
    sheetTitle.textContent = `Filter ${tab.label}`;
    sheetSub.textContent = `Persempit daftar ${tab.noun}.`;
    sheetBody.replaceChildren();
    const types = typeOptions(currentTab).map(([value, total]) => [
      value,
      value,
      total,
    ]);
    const months = monthOptions(currentTab).map(([key, total]) => [
      key,
      monthLabel(key),
      total,
    ]);
    if (types.length) {
      sheetBody.append(
        createSheetSection(tab.typeLabel, "fa-solid fa-tag", types, view.types),
      );
    }
    if (months.length) {
      sheetBody.append(
        createSheetSection(
          "Periode",
          "fa-solid fa-calendar-days",
          months,
          view.months,
        ),
      );
    }
    if (!types.length && !months.length) {
      sheetBody.append(
        el("p", "sheet-empty", "Belum ada pilihan filter untuk ditampilkan."),
      );
    }
    updateSheetApply();
  }

  function openSheet() {
    buildSheet();
    openModal(sheet, filterOpen);
  }

  /* ---------- kartu ---------- */

  function posterSrc(item) {
    return getSafeUrl(item.poster, {
      purpose: "image",
      fallback: CONFIG.defaultPoster,
    });
  }

  function attachPosterFallback(image) {
    image.referrerPolicy = "no-referrer";
    image.addEventListener(
      "error",
      () => {
        image.src = CONFIG.defaultPoster;
      },
      { once: true },
    );
    // Thumbnail Drive untuk file yang tidak publik/bukan gambar berupa ikon kecil.
    image.addEventListener("load", () => {
      const isDriveThumbnail = image.src.includes("drive.google.com/thumbnail");
      if (
        isDriveThumbnail &&
        image.naturalWidth &&
        Math.max(image.naturalWidth, image.naturalHeight) <= 512
      ) {
        image.src = CONFIG.defaultPoster;
      }
    });
  }

  function typeIcon(item) {
    return tabById(item.tab).icon;
  }

  function createFact(iconName, label, value) {
    const fact = el("div", "competition-fact");
    const factLabel = el("span", "fact-label");
    factLabel.append(createIcon(iconName), document.createTextNode(label));
    fact.append(factLabel, el("span", "fact-value", value));
    return fact;
  }

  function shortDate(value) {
    return value
      ? formatDate(value, { day: "numeric", month: "short", year: "numeric" })
      : "-";
  }

  function createCard(item) {
    const status = eventStatus(item);
    const card = el(
      "article",
      `card competition-card event-card is-${status.className}`,
    );

    const posterButton = button("poster-button");
    posterButton.setAttribute("aria-label", `Lihat detail ${item.title}`);
    const image = el("img");
    image.alt = `Poster ${item.title}`;
    image.loading = "lazy";
    image.src = posterSrc(item);
    attachPosterFallback(image);
    const statusBadge = el(
      "span",
      `card-overlay card-status is-${status.className}`,
      status.label,
    );
    const categoryBadge = el("span", "card-overlay card-category");
    categoryBadge.append(
      createIcon(typeIcon(item)),
      document.createTextNode(splitTypes(item)[0] || tabById(item.tab).label),
    );
    posterButton.append(image, statusBadge, categoryBadge);
    if (status.className === "ending") {
      const countdown = el("span", "card-overlay card-countdown");
      countdown.append(
        createIcon("fa-solid fa-bell"),
        document.createTextNode(countdownText(status.days)),
      );
      posterButton.append(countdown);
    }
    posterButton.addEventListener("click", () => openDetail(item, posterButton));

    const body = el("div", "competition-body");
    const meta = el("div", "competition-meta");
    const organizer = el("div", "organizer-text");
    organizer.append(
      createIcon("fa-solid fa-building"),
      document.createTextNode(item.organizer || "-"),
    );
    const pill = el("span", "scale-pill");
    if (item.kind === "lomba") {
      pill.append(
        createIcon("fa-solid fa-globe"),
        document.createTextNode(item.scale || "Umum"),
      );
    } else {
      pill.append(
        createIcon("fa-solid fa-money-bill-wave"),
        document.createTextNode(item.fee || "Gratis"),
      );
    }
    meta.append(organizer, pill);

    const facts = el("div", "competition-facts");
    if (item.kind === "lomba") {
      facts.append(
        createFact("fa-solid fa-money-bill-wave", "Biaya", item.fee || "Gratis"),
      );
    } else {
      facts.append(
        createFact("fa-solid fa-calendar-day", "Pelaksanaan", formatEventDate(item)),
      );
    }
    facts.append(createFact("fa-solid fa-calendar", "Deadline", shortDate(item.deadline)));

    const detailButton = button(
      "btn card-action",
      "Lihat Detail Lengkap",
      "fa-solid fa-eye",
    );
    detailButton.addEventListener("click", () => openDetail(item, detailButton));

    body.append(el("h3", "", item.title), meta, facts, detailButton);
    card.append(posterButton, body);
    return card;
  }

  /* ---------- modal detail ---------- */

  function createDetailSection(iconName, headingText, children, modifier = "") {
    const section = el("section", "detail-section");
    const title = el("h3");
    title.append(
      createIcon(`${iconName} icon-gap`),
      document.createTextNode(headingText),
    );
    const box = el("div", `detail-box${modifier ? ` ${modifier}` : ""}`);
    box.append(children);
    section.append(title, box);
    return section;
  }

  function createSummaryItem(iconName, tone, kicker, value, sub, subIcon) {
    const item = el("div", "detail-summary-item");
    const icon = el("span", `detail-icon ${tone}`);
    icon.append(createIcon(iconName));
    const text = el("div");
    text.append(el("span", "detail-kicker", kicker), el("span", "detail-value", value));
    if (sub) {
      const extra = el("span", "detail-scale");
      extra.append(createIcon(subIcon), document.createTextNode(sub));
      text.append(extra);
    }
    item.append(icon, text);
    return item;
  }

  function createDeadlineBlock(item, status, introText) {
    const block = el("div");
    block.append(el("p", "", introText || "-"));
    const row = el("div", "deadline-row");
    const pill = el("span", "deadline-pill");
    if (status.className === "ending") pill.classList.add("is-ending");
    pill.append(
      createIcon("fa-solid fa-calendar-days"),
      document.createTextNode(
        item.deadline
          ? formatDate(item.deadline, { day: "numeric", month: "long", year: "numeric" })
          : "-",
      ),
    );
    row.append(el("span", "", "Batas Pendaftaran"), pill);
    block.append(row);
    if (status.className === "ending") {
      const note = el("p", "event-ending-note");
      note.append(
        createIcon("fa-solid fa-triangle-exclamation"),
        document.createTextNode(countdownText(status.days)),
      );
      block.append(note);
    }
    return block;
  }

  function openDetail(item, opener) {
    const tab = tabById(item.tab);
    const status = eventStatus(item);
    modalTitle.textContent = tab.detailTitle;
    modalText.textContent = tab.detailText;
    modalBody.replaceChildren();
    const wrapper = el("div", "detail-grid");

    const image = el("img", "modal-poster");
    image.alt = `Poster ${item.title || "kegiatan"}`;
    image.src = posterSrc(item);
    attachPosterFallback(image);

    const content = el("div", "detail-content");
    const summary = el("div", "detail-summary");
    if (item.kind === "lomba") {
      summary.append(
        createSummaryItem(
          "fa-solid fa-building",
          "blue",
          "Penyelenggara",
          item.organizer || "-",
          item.scale || "Umum",
          "fa-solid fa-globe",
        ),
      );
    } else {
      summary.append(
        createSummaryItem(
          "fa-solid fa-building",
          "blue",
          "Penyelenggara",
          item.organizer || "-",
          item.location,
          "fa-solid fa-location-dot",
        ),
      );
    }
    summary.append(
      createSummaryItem(
        "fa-solid fa-money-bill-wave",
        "green",
        "Biaya / Fee",
        item.fee || "Gratis",
      ),
    );
    content.append(el("h2", "", item.title || tab.detailTitle), summary);

    const links = el("div", "linkified");
    if (item.kind === "lomba") {
      content.append(
        createDetailSection(
          "fa-solid fa-book-open",
          "Tema & Subtema",
          el("p", "event-description", item.theme || "-"),
        ),
        createDetailSection(
          "fa-solid fa-clock",
          "Timeline Lomba",
          createDeadlineBlock(item, status, item.timeline),
          "timeline-box",
        ),
      );
      appendLinkified(links, item.infoLinks);
      content.append(
        createDetailSection(
          "fa-solid fa-link",
          "Link Informasi / Guidebook",
          links,
          "link-box",
        ),
      );
    } else {
      const scheduleText = formatEventDate(item, { long: true });
      content.append(
        createDetailSection(
          "fa-solid fa-book-open",
          "Deskripsi Kegiatan",
          el("p", "event-description", item.description || "-"),
        ),
        createDetailSection(
          "fa-solid fa-clock",
          "Jadwal & Pendaftaran",
          createDeadlineBlock(item, status, scheduleText),
          "timeline-box",
        ),
      );
      if (item.certificate) {
        content.append(
          createDetailSection(
            "fa-solid fa-award",
            "Sertifikat & Fasilitas",
            el("p", "", item.certificate),
          ),
        );
      }
      appendLinkified(links, item.infoLink);
      content.append(
        createDetailSection("fa-solid fa-link", "Link Informasi", links, "link-box"),
      );
      const registerUrl = getSafeUrl(item.registerLink);
      if (status.expired) {
        const closed = el("p", "event-closed");
        closed.append(
          createIcon("fa-solid fa-clock-rotate-left"),
          document.createTextNode("Pendaftaran sudah ditutup."),
        );
        content.append(closed);
      } else if (registerUrl) {
        const register = el("a", "btn card-action event-register");
        register.href = registerUrl;
        register.target = "_blank";
        register.rel = "noopener noreferrer";
        register.append(
          createIcon("fa-solid fa-arrow-right"),
          document.createTextNode("Daftar Sekarang"),
        );
        content.append(register);
      }
    }

    wrapper.append(image, content);
    modalBody.append(wrapper);
    openModal(detailModal, opener);
  }

  /* ---------- render utama ---------- */

  const pageSize = () => (window.innerWidth <= 640 ? 6 : 9);

  function createSkeleton(tab) {
    const fragment = document.createDocumentFragment();
    const status = el(
      "span",
      "visually-hidden",
      `Mengambil informasi ${tab.noun} terbaru.`,
    );
    status.setAttribute("role", "status");
    fragment.append(status);
    for (let i = 0; i < 6; i += 1) {
      const card = el("article", "card competition-card skeleton-card");
      card.setAttribute("aria-hidden", "true");
      const body = el("div", "skeleton-body");
      body.append(
        el("span", "skeleton-line skeleton-line--title"),
        el("span", "skeleton-line"),
        el("span", "skeleton-line skeleton-line--short"),
        el("span", "skeleton-block"),
      );
      card.append(el("div", "skeleton-poster"), body);
      fragment.append(card);
    }
    return fragment;
  }

  function renderState(tab, view, source, items) {
    if (source.status === "loading" || source.status === "idle") {
      return createSkeleton(tab);
    }
    if (source.status === "error") {
      return createState("error", describeError(source.error), () =>
        loadSource(sourceKeyFor(tab.id)),
      );
    }
    if (!items.length) {
      return createState(
        "empty",
        `Belum ada informasi ${tab.noun} yang tersedia.`,
      );
    }
    const empty = createState(
      "empty",
      "Coba gunakan kata kunci atau filter lain.",
    );
    if (hasAnyFilter(view)) {
      const reset = button(
        "btn",
        "Hapus Semua Filter",
        "fa-solid fa-rotate-left",
      );
      reset.addEventListener("click", () => {
        view.query = "";
        view.status = "";
        view.types.clear();
        view.months.clear();
        view.page = 1;
        render();
      });
      empty.append(reset);
    }
    return empty;
  }

  function render(options = {}) {
    const { restoreFocus = false, focusTarget = "grid" } = options;
    syncTabs();
    const tab = tabById(currentTab);
    const view = currentView();
    const source = sources[sourceKeyFor(currentTab)];
    const items = tabItems(currentTab);
    const ready = source.status === "ready";

    heading.textContent = tab.heading;
    document.title = `${tab.label} | Info Event`;
    search.placeholder = `Cari ${tab.noun}...`;
    if (search.value !== view.query) search.value = view.query;
    searchClear.hidden = !view.query;
    if (sort.value !== view.sort) sort.value = view.sort;
    const filterTotal = activeFilterCount(view);
    filterBadge.hidden = filterTotal === 0;
    filterBadge.textContent = String(filterTotal);
    filterOpen.classList.toggle("is-active", filterTotal > 0);
    filterOpen.setAttribute(
      "aria-label",
      filterTotal ? `Filter, ${filterTotal} aktif` : "Filter",
    );
    renderStatusChips(items, ready);
    renderActiveFilters();

    const filtered = ready ? filteredItems() : [];
    count.textContent = ready ? `${filtered.length} ${tab.noun}` : "";
    count.hidden = !ready;
    grid.replaceChildren();
    if (!ready || !filtered.length) {
      grid.append(renderState(tab, view, source, items));
      pagination.hidden = true;
      return;
    }

    const size = pageSize();
    const totalPages = Math.ceil(filtered.length / size);
    view.page = Math.min(Math.max(view.page, 1), totalPages);
    filtered.slice((view.page - 1) * size, view.page * size).forEach((item) => {
      const card = createCard(item);
      grid.append(card);
      revealElement(card, grid.children.length - 1);
    });
    pagination.hidden = totalPages <= 1;
    document.querySelector("#page-info").textContent =
      `Halaman ${view.page} dari ${totalPages}`;
    const prevButton = document.querySelector("#prev-page");
    const nextButton = document.querySelector("#next-page");
    prevButton.disabled = view.page === 1;
    nextButton.disabled = view.page === totalPages;
    if (restoreFocus) {
      heading.scrollIntoView({ behavior: "smooth", block: "start" });
      window.requestAnimationFrame(() => {
        grid.setAttribute("tabindex", "-1");
        const target =
          focusTarget === "next" && !nextButton.disabled
            ? nextButton
            : focusTarget === "prev" && !prevButton.disabled
              ? prevButton
              : grid;
        target.focus({ preventScroll: true });
      });
    }
  }

  /* ---------- pemuatan data ---------- */

  async function loadSource(key) {
    const source = sources[key];
    if (!source.configured()) {
      console.warn(
        "Info Event: isi CONFIG.eventUrl di js/utils.js dengan link Google Sheets (publish to web).",
      );
      source.items = [];
      source.status = "ready";
      render();
      return;
    }
    source.status = "loading";
    source.error = null;
    render();
    try {
      source.items = await source.load();
      source.status = "ready";
    } catch (error) {
      source.error = error;
      source.status = "error";
    }
    render();
  }

  /* ---------- event ---------- */

  buildTabs();
  buildStatusChips();

  search.addEventListener("input", () => {
    const view = currentView();
    view.query = search.value;
    view.page = 1;
    render();
  });
  searchClear.addEventListener("click", () => {
    const view = currentView();
    view.query = "";
    view.page = 1;
    render();
    search.focus();
  });
  sort.addEventListener("change", () => {
    const view = currentView();
    view.sort = sort.value;
    view.page = 1;
    render();
  });
  filterOpen.addEventListener("click", openSheet);
  sheetReset.addEventListener("click", () => {
    const view = currentView();
    view.types.clear();
    view.months.clear();
    view.page = 1;
    render();
    buildSheet();
  });
  document.querySelector("#prev-page").addEventListener("click", () => {
    const view = currentView();
    if (view.page > 1) {
      view.page -= 1;
      render({ restoreFocus: true, focusTarget: "prev" });
    }
  });
  document.querySelector("#next-page").addEventListener("click", () => {
    const view = currentView();
    view.page += 1;
    render({ restoreFocus: true, focusTarget: "next" });
  });
  window.addEventListener("hashchange", () => {
    const id = hashTab();
    if (id && id !== currentTab) setTab(id, { updateHash: false });
  });

  render();
  loadSource("lomba");
  loadSource("events");
}
