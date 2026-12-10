import { defineTranslations } from "@getpaseo/plugin/client";
import type { ComponentFamily, LanguageId, PaneLocation, ThemeId, UiLanguage } from "./theme";

export const pluginMessages = defineTranslations({
  resources: {
    en: {
      tabTheme: "Theme",
      tabComponents: "Components",
      tabGeneral: "General",
      galleryTitle: "Interactive UI gallery",
      openGallery: "Interactive UI: Component gallery",
      toggleMode:"Change UI mode",modeLoading:"UI: Loading…",modeChat:"UI: Chat only",modePanels:"UI: Chat + panels",
    },
    ko: {
      tabTheme: "테마",
      tabComponents: "세부 스타일",
      tabGeneral: "일반",
      galleryTitle: "Interactive UI 갤러리",
      openGallery: "Interactive UI: 컴포넌트 갤러리",
      toggleMode:"UI 모드 변경",modeLoading:"UI: 불러오는 중…",modeChat:"UI: 채팅만",modePanels:"UI: 채팅 + 패널",
    },
  },
});

export type SettingsCopy = {
  themeSection: string;
  accentSection: string;
  followPaseoLabel: string;
  followPaseoHint: string;
  followPaseoShort: string;
  pickButton: string;
  openColorPicker: string;
  colorHue: string;
  colorSaturationLightness: string;
  selectedAccentColor: string;
  colorPresets: string;
  presetColorLabel: (hex: string) => string;
  sessionSection:string;defaultModeLabel:string;defaultModeHint:string;modeChat:string;modePanels:string;
  colorInputLabel: string;
  colorInputPlaceholder: string;
  colorInvalidHint: string;
  channelAriaLabel: (channel: string) => string;
  previewSection: string;
  componentsSection: string;
  componentsReset: string;
  componentsDefault: string;
  componentsInherit: (themeLabel: string) => string;
  componentsPreviewSection: string;
  panelSection: string;
  formSection: string;
  formDestinationLabel: string;
  formDestinationHint: string;
  formSend: string;
  formComposer: string;
  paneLocationLabel: string;
  paneLocationHint: string;
  languageSection: string;
  languageLabel: string;
  languageHint: string;
  themes: Record<ThemeId, { label: string; summary: string }>;
  families: Record<ComponentFamily, { label: string; hint: string }>;
  paneLocations: Record<PaneLocation, string>;
  languages: Record<LanguageId, string>;
  preview: {
    title: string;
    goalLabel: string;
    goalNote: string;
    budgetLabel: string;
    budgetValue: string;
    budgetNote: string;
    weeklyChart: string;
    chartDays: [string, string, string];
    chartUnit: string;
    teamSpend: string;
    teamA: string;
    teamB: string;
    milestones: string;
    milestone1: string;
    milestone2: string;
    readyTitle: string;
    readyBody: string;
    tableTitle: string;
    tableCols: [string, string, string];
    tableRows: [[string, string, number], [string, string, number]];
    todoTitle: string;
    todo1: string;
    todo2: string;
    progressTitle: string;
    timelineTitle: string;
    timelineTimes: [string, string];
    timelineEvents: [[string, string], [string, string]];
    calculatorTitle: string;
    form: { title:string; name:string; note:string; choice:string; options:string[]; singleChoice:string;singleOptions:string[];approved:string; submit:string; tabsTitle:string; inputTab:string; choiceTab:string };
  };
};

export const settingsCopy: Record<UiLanguage, SettingsCopy> = {
  en: {
    themeSection: "Style",
    accentSection: "Accent color",
    followPaseoLabel: "Match Paseo color",
    followPaseoHint: "Use the same accent color as your Paseo app.",
    followPaseoShort: "Paseo color",
    pickButton: "Pick",
    openColorPicker: "Open color picker",
    colorHue: "Hue",
    colorSaturationLightness: "Saturation / lightness",
    selectedAccentColor: "Selected accent color",
    colorPresets: "Color choices",
    presetColorLabel: hex => "Choose " + hex,
    sessionSection:"New conversations",defaultModeLabel:"Default UI mode",defaultModeHint:"Choose the default for new conversations on this host. You can override it in the composer before starting; existing conversations keep their mode.",modeChat:"Chat UI only",modePanels:"Chat UI + panels",
    colorInputLabel: "Custom accent color",
    colorInputPlaceholder: "#65C9BA or rgb(101, 201, 186)",
    colorInvalidHint: "Enter a hex (#RRGGBB) or rgb(r, g, b) color",
    channelAriaLabel: channel => `${channel} color channel`,
    previewSection: "Preview",
    componentsSection: "Style by section",
    componentsReset: "Reset all",
    componentsDefault: "Default",
    componentsInherit: themeLabel => `Default (${themeLabel})`,
    componentsPreviewSection: "Style preview",
    panelSection: "Work panel",
    formSection: "Form responses",
    formDestinationLabel: "Deliver answers to",
    formDestinationHint: "Send answers immediately, or append them to the message input to review and edit before sending. Existing message text is kept.",
    formSend: "Send directly to the agent",
    formComposer: "Add to message input",
    paneLocationLabel: "Open in",
    paneLocationHint: "Choose where checklists and plans open. You can drag open tabs anytime.",
    languageSection: "Language",
    languageLabel: "Settings language",
    languageHint: "Choose the language for Interactive UI settings.",
    themes: {
      fieldwork: { label: "Fieldwork", summary: "Balanced cards and wide bars" },
      ledger: { label: "Ledger", summary: "Sharp corners and ruled lines" },
      paseo: { label: "Paseo", summary: "Quiet style matching Paseo" },
      editorial: { label: "Editorial", summary: "Open document rules and headlines" },
      soft: { label: "Soft", summary: "Rounded cards and capsule bars" },
    },
    families: {
      summary: { label: "Summary & callouts", hint: "Key numbers, progress bars, badges and notices" },
      charts: { label: "Charts & comparisons", hint: "Bar charts and side-by-side comparisons" },
      data: { label: "Tables & schedules", hint: "Tables, timelines, calendars and boards" },
      work: { label: "Tasks & plans", hint: "Checklists, plans, kanban, schedules and calculators" },
      forms: { label: "Input forms & tabs", hint: "Input fields, choices, checkboxes, submit buttons and tabs" },
    },
    paneLocations: {
      explorer: "Right sidebar",
      workspace: "Beside chat",
    },
    languages: {
      paseo: "Follow Paseo",
      en: "English",
      ko: "한국어",
    },
    preview: {
      title: "Preview",
      form:{title:"Release feedback",name:"Your name",note:"Notes for the agent",singleChoice:"Rollout strategy",singleOptions:["Gradual rollout","Full rollout"],choice:"Include features",options:["Dark mode","CSV export"],approved:"Ready for review",submit:"Try submission",tabsTitle:"Interactive form",inputTab:"Input form",choiceTab:"Quick choice"},
      goalLabel: "Goal progress",
      goalNote: "18 / 25 done",
      budgetLabel: "Budget left",
      budgetValue: "$4,200",
      budgetNote: "On track",
      weeklyChart: "Weekly activity",
      chartDays: ["Mon", "Wed", "Fri"],
      chartUnit: "items",
      teamSpend: "Monthly spend",
      teamA: "Design",
      teamB: "Operations",
      milestones: "Upcoming milestones",
      milestone1: "Kickoff notes",
      milestone2: "Team launch",
      readyTitle: "All set",
      readyBody: "Everything is on track for next week.",
      tableTitle: "Quarterly summary",
      tableCols: ["Team", "Status", "Tasks"],
      tableRows: [
        ["Design", "On track", 12],
        ["Operations", "Review", 8],
      ],
      todoTitle: "Launch checklist",
      todo1: "Confirm schedule",
      todo2: "Share summary notes",
      progressTitle: "Release preparation",
      timelineTitle: "Recent activity",
      timelineTimes: ["Dec 8", "Dec 10"],
      timelineEvents: [["Draft approved", "The team confirmed the first draft."], ["Schedule confirmed", "The release date is set for Dec 18."]],
      calculatorTitle: "Print estimate ($)",
    },
  },
  ko: {
    themeSection: "기본 스타일",
    accentSection: "강조 색상",
    followPaseoLabel: "Paseo 색상 사용",
    followPaseoHint: "현재 Paseo 앱의 강조 색상을 그대로 따릅니다.",
    followPaseoShort: "Paseo 색상",
    pickButton: "선택",
    openColorPicker: "색상 선택기 열기",
    colorHue: "색조",
    colorSaturationLightness: "채도 / 명도",
    selectedAccentColor: "선택된 강조 색상",
    colorPresets: "추천 색상",
    presetColorLabel: hex => hex + " 선택",
    sessionSection:"새 대화",defaultModeLabel:"기본 UI 모드",defaultModeHint:"이 호스트에서 새로 시작하는 대화의 기본값입니다. 시작 전 입력창에서 바꿀 수 있으며, 기존 대화의 모드는 유지됩니다.",modeChat:"채팅 UI만",modePanels:"채팅 UI + 패널",
    colorInputLabel: "강조 색상 입력",
    colorInputPlaceholder: "#65C9BA 또는 rgb(101, 201, 186)",
    colorInvalidHint: "#RRGGBB 또는 rgb(r, g, b) 형식으로 입력하세요",
    channelAriaLabel: channel => `${channel} 색상 값`,
    previewSection: "미리보기",
    componentsSection: "종류별 스타일",
    componentsReset: "모두 초기화",
    componentsDefault: "기본값",
    componentsInherit: themeLabel => `기본값 (${themeLabel})`,
    componentsPreviewSection: "스타일 미리보기",
    panelSection: "작업 화면",
    formSection: "입력폼 응답",
    formDestinationLabel: "응답 전달 위치",
    formDestinationHint: "바로 메시지를 보내거나, 입력창에 넣어 확인·수정한 뒤 직접 전송할 수 있습니다. 기존에 작성한 메시지는 유지됩니다.",
    formSend: "에이전트에게 바로 전송",
    formComposer: "메시지 입력창에 넣기",
    paneLocationLabel: "열기 위치",
    paneLocationHint: "체크리스트나 계획표가 처음 열리는 위치입니다. 열린 탭은 언제든 드래그해 옮길 수 있습니다.",
    languageSection: "언어",
    languageLabel: "설정 언어",
    languageHint: "Interactive UI 설정 화면에 표시할 언어를 고릅니다.",
    themes: {
      fieldwork: { label: "Fieldwork", summary: "균형 잡힌 카드와 굵은 막대" },
      ledger: { label: "Ledger", summary: "각진 모서리와 눈금 구분선" },
      paseo: { label: "Paseo", summary: "Paseo와 어우러지는 차분한 스타일" },
      editorial: { label: "Editorial", summary: "박스 없이 선과 여백으로 정돈한 문서형" },
      soft: { label: "Soft", summary: "둥근 카드와 캡슐형 막대" },
    },
    families: {
      summary: { label: "요약 및 알림", hint: "핵심 숫자, 진행률, 배지, 안내 박스" },
      charts: { label: "차트 및 비교", hint: "막대 차트와 항목 비교 그래프" },
      data: { label: "표 및 일정", hint: "표, 타임라인, 달력, 보드" },
      work: { label: "할 일 및 계획", hint: "체크리스트, 계획표, 칸반, 일정과 계산기" },
      forms: { label: "입력폼 및 탭", hint: "입력칸, 선택지, 체크박스, 제출 버튼과 탭" },
    },
    paneLocations: {
      explorer: "오른쪽 사이드바",
      workspace: "채팅 옆 분할",
    },
    languages: {
      paseo: "Paseo 따르기",
      en: "English",
      ko: "한국어",
    },
    preview: {
      title: "미리보기",
      form:{title:"출시 의견",name:"이름",note:"에이전트에게 전달할 메모",singleChoice:"배포 방식",singleOptions:["점진적 배포","전체 배포"],choice:"포함할 기능",options:["다크 모드","CSV 내보내기"],approved:"검토 준비 완료",submit:"제출 체험",tabsTitle:"인터랙티브 입력폼",inputTab:"입력폼",choiceTab:"간단한 선택"},
      goalLabel: "목표 달성률",
      goalNote: "18 / 25 완료",
      budgetLabel: "남은 예산",
      budgetValue: "₩420만",
      budgetNote: "계획대로 진행",
      weeklyChart: "주간 진행량",
      chartDays: ["월", "수", "금"],
      chartUnit: "건",
      teamSpend: "월별 지출",
      teamA: "디자인",
      teamB: "운영",
      milestones: "주요 일정",
      milestone1: "초안 정리",
      milestone2: "정식 오픈",
      readyTitle: "준비 완료",
      readyBody: "다음 주 일정에 맞춰 준비가 끝났습니다.",
      tableTitle: "분기 요약",
      tableCols: ["팀", "상태", "완료"],
      tableRows: [
        ["디자인", "순조로움", 12],
        ["운영", "검토 중", 8],
      ],
      todoTitle: "출시 체크리스트",
      todo1: "일정 최종 확인",
      todo2: "공유 문서 정리",
      progressTitle: "출시 준비",
      timelineTitle: "최근 활동",
      timelineTimes: ["12월 8일", "12월 10일"],
      timelineEvents: [["초안 승인", "팀이 첫 초안을 확인했습니다."], ["일정 확정", "12월 18일로 출시일을 정했습니다."]],
      calculatorTitle: "인쇄 비용 (천 원)",
    },
  },
};
