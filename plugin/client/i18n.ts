import { defineTranslations } from "@getpaseo/plugin/client";
import type { LanguageId, PaneLocation, ThemeId, UiLanguage } from "./theme";

export const pluginMessages = defineTranslations({
  resources: {
    en: {
      settingsTitle: "Appearance & layout",
      galleryTitle: "Interactive UI gallery",
      openGallery: "Interactive UI: Component gallery",
    },
    ko: {
      settingsTitle: "외관 및 배치",
      galleryTitle: "Interactive UI 갤러리",
      openGallery: "Interactive UI: 컴포넌트 갤러리",
    },
  },
});

export type SettingsCopy = {
  appearanceSection: string;
  themeLabel: string;
  themeHint: string;
  followPaseoLabel: string;
  followPaseoHint: string;
  followPaseoShort: string;
  pickColor: string;
  colorPlaceholder: string;
  colorInvalid: string;
  layoutSection: string;
  paneLocationLabel: string;
  paneLocationHint: string;
  languageLabel: string;
  languageHint: string;
  previewSection: (themeLabel: string, accentLabel: string) => string;
  previewBanner: string;
  themes: Record<ThemeId, { label: string; summary: string }>;
  paneLocations: Record<PaneLocation, string>;
  languages: Record<LanguageId, string>;
  preview: {
    title: string;
    completed: string;
    responseTime: string;
    candidateBuild: string;
    weeklyThroughput: string;
    throughputDays: [string, string, string];
    throughputUnit: string;
    latency: string;
    baseline: string;
    candidate: string;
    milestones: string;
    designReview: string;
    releaseCandidate: string;
    reviewComplete: string;
    reviewCompleteBody: string;
  };
};

export const settingsCopy: Record<UiLanguage, SettingsCopy> = {
  en: {
    appearanceSection: "Interactive UI appearance",
    themeLabel: "Theme",
    themeHint: "Controls layout style across chat, work panes and gallery on this device.",
    followPaseoLabel: "Follow Paseo color",
    followPaseoHint: "Use your active Paseo UI accent color automatically.",
    followPaseoShort: "Follow Paseo",
    pickColor: "PICK",
    colorPlaceholder: "#65C9BA or rgb(101, 201, 186)",
    colorInvalid: "Enter #RRGGBB or rgb(r, g, b)",
    layoutSection: "Work pane & language",
    paneLocationLabel: "Default location",
    paneLocationHint: "Open persistent work panes in the collapsible right Explorer sidebar or as a split pane beside chat. Tabs can still be dragged between both.",
    languageLabel: "Language",
    languageHint: "Follow Paseo's app language by default, or choose a language for Interactive UI settings.",
    previewSection: (themeLabel, accentLabel) => `Preview (${themeLabel} / ${accentLabel})`,
    previewBanner: "LIVE THEME PREVIEW",
    themes: {
      fieldwork: { label: "Fieldwork", summary: "Track bars and narrow table reflow" },
      ledger: { label: "Ledger", summary: "Calibrated ticks and crisp 2px corners" },
      paseo: { label: "Paseo", summary: "Quiet flat bars matching Paseo chrome" },
    },
    paneLocations: {
      explorer: "Explorer (right sidebar)",
      workspace: "Split pane (beside chat)",
    },
    languages: {
      paseo: "Follow Paseo",
      en: "English",
      ko: "한국어",
    },
    preview: {
      title: "Theme preview",
      completed: "Completed",
      responseTime: "Response time",
      candidateBuild: "Candidate build",
      weeklyThroughput: "Weekly throughput",
      throughputDays: ["Mon", "Wed", "Thu"],
      throughputUnit: "tasks",
      latency: "Latency (ms)",
      baseline: "Baseline",
      candidate: "Candidate",
      milestones: "Milestones",
      designReview: "Design review",
      releaseCandidate: "Release candidate",
      reviewComplete: "Review complete",
      reviewCompleteBody: "No blocking issues remain.",
    },
  },
  ko: {
    appearanceSection: "Interactive UI 외관",
    themeLabel: "테마",
    themeHint: "이 기기의 채팅, 작업 Pane, 갤러리 전반의 레이아웃 스타일을 설정합니다.",
    followPaseoLabel: "Paseo 색상 따르기",
    followPaseoHint: "현재 Paseo UI 강조 색상을 자동으로 따릅니다.",
    followPaseoShort: "Paseo 색상",
    pickColor: "선택",
    colorPlaceholder: "#65C9BA 또는 rgb(101, 201, 186)",
    colorInvalid: "#RRGGBB 또는 rgb(r, g, b) 형식으로 입력하세요",
    layoutSection: "작업 Pane 및 언어",
    paneLocationLabel: "기본 열기 위치",
    paneLocationHint: "영속 작업 Pane을 접고 펼칠 수 있는 오른쪽 Explorer 사이드바에 열지, 채팅 옆 분할 Pane으로 열지 선택합니다. 열린 탭은 언제든 양쪽으로 드래그할 수 있습니다.",
    languageLabel: "언어",
    languageHint: "기본적으로 Paseo 앱 언어를 따르며, Interactive UI 설정 화면의 언어를 직접 지정할 수 있습니다.",
    previewSection: (themeLabel, accentLabel) => `미리보기 (${themeLabel} / ${accentLabel})`,
    previewBanner: "실시간 테마 미리보기",
    themes: {
      fieldwork: { label: "Fieldwork", summary: "트랙 막대와 좁은 화면 표 자동 재배치" },
      ledger: { label: "Ledger", summary: "눈금 막대와 깔끔한 2px 모서리" },
      paseo: { label: "Paseo", summary: "Paseo 기본 UI와 어울리는 플랫 막대" },
    },
    paneLocations: {
      explorer: "Explorer (오른쪽 사이드바)",
      workspace: "분할 Pane (채팅 옆)",
    },
    languages: {
      paseo: "Paseo 언어 따르기",
      en: "English",
      ko: "한국어",
    },
    preview: {
      title: "테마 미리보기",
      completed: "완료율",
      responseTime: "응답 시간",
      candidateBuild: "후보 빌드",
      weeklyThroughput: "주간 처리량",
      throughputDays: ["월", "수", "목"],
      throughputUnit: "건",
      latency: "지연 시간 (ms)",
      baseline: "기준",
      candidate: "후보",
      milestones: "마일스톤",
      designReview: "디자인 검토",
      releaseCandidate: "릴리스 후보",
      reviewComplete: "검토 완료",
      reviewCompleteBody: "남아 있는 차단 이슈가 없습니다.",
    },
  },
};
