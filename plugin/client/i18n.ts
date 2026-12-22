import { defineTranslations } from "@getpaseo/plugin/client";
import type { ComponentGroup, LanguageId, PaneLocation, ThemeId, UiLanguage } from "./theme";
import type { ComponentSize } from "./design";
import type { UsageComponent } from "../shared/component-usage";

export const pluginMessages = defineTranslations({
  resources: {
    en: {
      tabTheme: "Theme",
      tabUsage: "Component usage",
      tabComponents: "Components",
      tabGeneral: "General",
      galleryTitle: "Interactive UI gallery",
      openGallery: "Interactive UI: Component gallery",
      modeLoading:"Loading UI mode…",modeChat:"UI: Chat only. Switch to chat and panels",modePanels:"UI: Chat and panels. Switch to chat only",
    },
    ko: {
      tabTheme: "테마",
      tabUsage: "컴포넌트 사용",
      tabComponents: "세부 스타일",
      tabGeneral: "일반",
      galleryTitle: "Interactive UI 갤러리",
      openGallery: "Interactive UI: 컴포넌트 갤러리",
      modeLoading:"UI 모드 불러오는 중…",modeChat:"UI: 채팅만. 채팅 + 패널로 전환",modePanels:"UI: 채팅 + 패널. 채팅만으로 전환",
    },
  },
});

export type SettingsCopy = {
  galleryTheme: string;
  followSettings: string;
  previewOverrides: string;
  themeSection: string;
  accentSection: string;
  primaryColor: string;
  secondaryColor: string;
  autoSecondary: string;
  secondaryHint: string;
  selectedSwatch: string;
  renderedSwatch: string;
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
  defaultProtocolLabel:string;defaultProtocolHint:string;
  proactiveSection: string;
  proactiveLabel: string;
  proactiveHint: string;
  filesSection: string;
  fileLimitLabel: string;
  fileLimitHint: (defaultMiB: number) => string;
  fileLimitWarning: string;
  colorInputLabel: string;
  colorInputPlaceholder: string;
  colorInvalidHint: string;
  channelAriaLabel: (channel: string) => string;
  previewSection: string;
  componentsSection: string;
  groupLabel: string;
  customCount: (count:number) => string;
  componentsReset: string;
  componentsDefault: string;
  sizeSection: string;
  sizes: Record<ComponentSize,string>;
  sizeLabel: (component:string,size:string)=>string;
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
  groups: Record<ComponentGroup, string>;
  components: Record<UsageComponent, string>;
  usage: { hint:string; search:string; empty:string; interaction:string; decisions:string; };
  paneLocations: Record<PaneLocation, string>;
  languages: Record<LanguageId, string>;
  preview: {
    sections: { charts: string; data: string; work: string; forms: string };
    stages: [string, string];
    title: string;
    goalLabel: string;
    goalNote: string;
    budgetLabel: string;
    budgetValue: string;
    budgetNote: string;
    budgetDetail: string;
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
    estimateTitle: string;
    release: {
      topic: string;
      options: [[string, string], [string, string], [string, string]];
      speed: string;
      coverage: string;
      basis: string;
      questions: string[];
    };
    form: { title:string; name:string; note:string; choice:string; options:string[]; singleChoice:string;singleOptions:string[];approved:string; submit:string; tabsTitle:string; inputTab:string; choiceTab:string };
  };
};

export const settingsCopy: Record<UiLanguage, SettingsCopy> = {
  en: {
    themeSection: "Style",
    galleryTheme: "Theme",
    followSettings: "Follow settings",
    previewOverrides: "Preview includes saved component styles. Change or reset them in Components.",
    accentSection: "Accent color",
    primaryColor: "Primary",
    secondaryColor: "Secondary",
    autoSecondary: "Auto (derive from primary)",
    secondaryHint: "Used for chart series, related diagram nodes and tinted panels.",
    selectedSwatch: "Chosen",
    renderedSwatch: "Adjusted for contrast",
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
    sessionSection:"New conversations",defaultModeLabel:"Default UI mode",defaultModeHint:"Choose the default for new conversations. You can override it in the composer before starting. Existing conversations keep their mode.",modeChat:"Chat UI only",modePanels:"Chat UI + panels",
    defaultProtocolLabel:"Default UI runtime",defaultProtocolHint:"Both runtimes use the same compact model syntax. Changes apply only to new conversations.",
    proactiveSection: "Interactive UI usage",
    proactiveLabel: "Proactive UI",
    proactiveHint: "Render structured or interactive replies as UI by default, even when skills specify markdown templates. Turn off to use UI only when needed. Applies the next time a session opens.",
    filesSection: "Workspace files",
    fileLimitLabel: "CSV and JSON file size limit",
    fileLimitHint: size => `Default: ${size} MiB. Applies to the next load or refresh on this host. Up to 100,000 cells per file.`,
    fileLimitWarning: "Large files use more memory and may slow down the host and connected devices.",
    colorInputLabel: "Custom accent color",
    colorInputPlaceholder: "#65C9BA or rgb(101, 201, 186)",
    colorInvalidHint: "Enter a hex (#RRGGBB) or rgb(r, g, b) color",
    channelAriaLabel: channel => `${channel} color channel`,
    previewSection: "Preview",
    componentsSection: "Components",
    groupLabel: "Group",
    customCount: count => `${count} custom`,
    componentsReset: "Reset all",
    componentsDefault: "Default",
    sizeSection: "Size",
    sizes: {compact:"Compact",normal:"Default",large:"Large"},
    sizeLabel: (component,size)=>`${component} size: ${size}`,
    componentsInherit: themeLabel => `Default (${themeLabel})`,
    componentsPreviewSection: "Component style",
    panelSection: "Work panel",
    formSection: "Form responses",
    formDestinationLabel: "Deliver answers to",
    formDestinationHint: "Choose the default delivery method. Change it beside any action without affecting other buttons. Adding to the message input keeps your draft.",
    formSend: "Send directly to the agent",
    formComposer: "Add to message input",
    paneLocationLabel: "Open in",
    paneLocationHint: "Choose where checklists and plans open. You can drag open tabs anytime.",
    languageSection: "Language",
    languageLabel: "Settings language",
    languageHint: "Choose the language for Interactive UI settings.",
    themes: {
      fieldwork: { label: "Fieldwork", summary: "Highlighted metrics and filled bar tracks" },
      ledger: { label: "Ledger", summary: "Aligned figures and ruled rows" },
      paseo: { label: "Paseo", summary: "Quiet style matching Paseo" },
      editorial: { label: "Editorial", summary: "Open document rules and headlines" },
      soft: { label: "Soft", summary: "Pastel panels and rounded bars" },
      aurora: { label: "Aurora", summary: "Luminous gradients and layered cards" },
      glass: { label: "Glass", summary: "Translucent controls with polished edges" },
      winxp: { label: "XP", summary: "Royale in light mode, Embedded in dark mode" },
      win95: { label: "w99", summary: "Classic bevels, recessed fields and navy title bars" },
      studio: { label: "Studio", summary: "Crisp monochrome framing with surgical accent" },
    },
    groups: {
      layout: "Layout & navigation", information: "Information", visualization: "Visualization",
      exploration: "Data exploration", tasks: "Task management", input: "User input",
    },
    usage: {
      hint:"Choose which components the AI can use in new conversations. Existing chats and work panes keep their settings.",
      search:"Search components", empty:"No matching components.", interaction:"Interactive answers", decisions:"Questions and choices",
    },
    components: {
      Play:"State playback", Scene:"Direct manipulation", Sample:"Component sample",
      Plot:"Series plot", Drawing:"Interactive drawing", Track:"Position and range", Swatch:"Color swatch", Grid:"Editable grid", DataView:"File data",
      TextInput:"Text input", TextArea:"Multiline text", NumberInput:"Number input", DatePicker:"Date picker", Checkbox:"Checkbox",
      Select:"Single select", MultiSelect:"Multiple select", Slider:"Slider", Button:"Submit & follow-ups",
      Text:"Text", Column:"Column", Row:"Row", Reveal:"Conditional content",
      Card: "Card", Tabs: "Tabs", Metric: "Metric",
      Chart: "Bar chart", Diagram: "Diagram", Table: "Table & editable records",
      Kanban: "Kanban", GuidedChoice: "Guided choice", InputForm: "Input form",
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
      sections: { charts: "Charts & comparisons", data: "Tables & timelines", work: "Tasks & plans", forms: "Forms & tabs" },
      stages: ["In progress", "Done"],
      title: "Launch overview",
      release: {
        topic: "What should we test before launch?",
        options: [
          ["Smoke test", "Check sign-in and checkout in 30 minutes. Skips refunds."],
          ["Core flows", "Spend half a day on checkout, refunds and account recovery."],
          ["Full regression", "Cover all devices and edge cases. Launch moves back two days."],
        ],
        speed: "Speed", coverage: "Coverage",
        basis: "Sample estimates: shorter runs score higher for speed, more scenarios for coverage.",
        questions: ["Which devices are most at risk?", "Can we test refunds in parallel?", "What would trigger a rollback?"],
      },
      form:{title:"Release feedback",name:"Your name",note:"Notes for the agent",singleChoice:"Rollout strategy",singleOptions:["Gradual rollout","Full rollout"],choice:"Include features",options:["Dark mode","CSV export"],approved:"Ready for review",submit:"Try submission",tabsTitle:"Interactive form",inputTab:"Input form",choiceTab:"Quick choice"},
      goalLabel: "Signups",
      goalNote: "+16% this week",
      budgetLabel: "Budget left",
      budgetValue: "$4,200",
      budgetNote: "On track", budgetDetail: "42% remaining",
      weeklyChart: "Weekly activity",
      chartDays: ["Mon", "Wed", "Fri"],
      chartUnit: "items",
      teamSpend: "Monthly spend",
      teamA: "Design",
      teamB: "Operations",
      milestones: "Upcoming milestones",
      milestone1: "Kickoff notes",
      milestone2: "Team launch",
      readyTitle: "Up next",
      readyBody: "Send invitations to early signups on December 18.",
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
      estimateTitle: "Print estimate ($)",
    },
  },
  ko: {
    themeSection: "기본 스타일",
    galleryTheme: "테마",
    followSettings: "설정 따르기",
    previewOverrides: "저장한 세부 스타일도 미리보기에 반영됩니다. 세부 스타일 탭에서 변경하거나 초기화할 수 있습니다.",
    accentSection: "강조 색상",
    primaryColor: "기본 색상",
    secondaryColor: "보조 색상",
    autoSecondary: "자동 (기본 색상에서 생성)",
    secondaryHint: "차트 계열, 다이어그램의 연결된 노드, 패널의 배경색에 사용합니다.",
    selectedSwatch: "선택한 색상",
    renderedSwatch: "대비 보정 후",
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
    sessionSection:"새 대화",defaultModeLabel:"기본 UI 모드",defaultModeHint:"새 대화에 적용할 기본값입니다. 시작 전 입력창에서 바꿀 수 있으며, 기존 대화의 모드는 유지됩니다.",modeChat:"채팅 UI만",modePanels:"채팅 UI + 패널",
    defaultProtocolLabel:"기본 UI 실행 엔진",defaultProtocolHint:"두 엔진은 같은 문법을 사용합니다. 변경 사항은 새 대화에만 적용됩니다.",
    proactiveSection: "UI 사용 방식",
    proactiveLabel: "적극적 UI 사용",
    proactiveHint: "구조화된 답변이나 상호작용이 필요한 답변에는 UI를 우선합니다. 스킬이 마크다운 양식을 지정한 경우에도 적용됩니다. 끄면 다음 세션부터 필요할 때만 UI를 사용합니다.",
    filesSection: "작업 폴더 파일",
    fileLimitLabel: "CSV 및 JSON 파일 크기 제한",
    fileLimitHint: size => `기본값은 ${size} MiB입니다. 이 호스트에서 다음에 파일을 불러오거나 새로고침할 때부터 적용됩니다. 파일당 최대 10만 셀까지 불러올 수 있습니다.`,
    fileLimitWarning: "큰 파일을 불러오면 메모리 사용량이 늘고 호스트와 연결된 기기의 응답이 느려질 수 있습니다.",
    colorInputLabel: "강조 색상 입력",
    colorInputPlaceholder: "#65C9BA 또는 rgb(101, 201, 186)",
    colorInvalidHint: "#RRGGBB 또는 rgb(r, g, b) 형식으로 입력하세요",
    channelAriaLabel: channel => `${channel} 색상 값`,
    previewSection: "미리보기",
    componentsSection: "컴포넌트",
    groupLabel: "분류",
    customCount: count => `개별 설정 ${count}개`,
    componentsReset: "모두 초기화",
    componentsDefault: "기본값",
    sizeSection: "크기",
    sizes: {compact:"작게",normal:"보통",large:"크게"},
    sizeLabel: (component,size)=>`${component} 크기: ${size}`,
    componentsInherit: themeLabel => `기본값 (${themeLabel})`,
    componentsPreviewSection: "컴포넌트 스타일",
    panelSection: "작업 화면",
    formSection: "입력폼 응답",
    formDestinationLabel: "응답 전달 위치",
    formDestinationHint: "기본 전송 방식을 정합니다. 각 버튼 오른쪽에서 해당 동작의 전송 방식만 변경할 수 있습니다. 입력창에 추가하면 작성 중인 메시지는 유지됩니다.",
    formSend: "에이전트에게 바로 전송",
    formComposer: "채팅 입력창에 추가",
    paneLocationLabel: "열기 위치",
    paneLocationHint: "체크리스트나 계획표가 처음 열리는 위치입니다. 열린 탭은 언제든 드래그해 옮길 수 있습니다.",
    languageSection: "언어",
    languageLabel: "설정 언어",
    languageHint: "Interactive UI 설정 화면에 표시할 언어를 고릅니다.",
    themes: {
      fieldwork: { label: "Fieldwork", summary: "강조한 지표와 트랙을 채우는 막대 차트" },
      ledger: { label: "Ledger", summary: "숫자를 오른쪽에 맞춘 장부형" },
      paseo: { label: "Paseo", summary: "Paseo와 어우러지는 차분한 스타일" },
      editorial: { label: "Editorial", summary: "박스 없이 선과 여백으로 정돈한 문서형" },
      soft: { label: "Soft", summary: "파스텔 색면과 둥근 막대" },
      aurora: { label: "Aurora", summary: "은은한 그라데이션과 겹쳐진 카드" },
      glass: { label: "Glass", summary: "빛이 맺히는 테두리와 반투명 컨트롤" },
      winxp: { label: "XP", summary: "라이트 모드는 Royale, 다크 모드는 Embedded" },
      win95: { label: "w99", summary: "각진 입체 테두리와 남색 제목 표시줄" },
      studio: { label: "Studio", summary: "선명한 모노톤 프레임과 절제된 포인트" },
    },
    groups: {
      layout: "레이아웃 및 탐색", information: "정보 표시", visualization: "데이터 시각화",
      exploration: "데이터 탐색", tasks: "작업 관리", input: "사용자 입력",
    },
    usage: {
      hint:"새 대화에서 AI가 사용할 컴포넌트를 선택하세요. 기존 대화와 작업 패널은 바뀌지 않습니다.",
      search:"컴포넌트 검색", empty:"검색 결과가 없습니다.", interaction:"미리보기와 탐색", decisions:"질문과 선택",
    },
    components: {
      Play:"상태 재생", Scene:"직접 조작", Sample:"컴포넌트 샘플",
      Plot:"시리즈 차트", Drawing:"직접 조작 그림", Track:"위치와 구간", Swatch:"색상 견본", Grid:"격자 편집", DataView:"파일 데이터",
      TextInput:"한 줄 입력", TextArea:"여러 줄 입력", NumberInput:"숫자 입력", DatePicker:"날짜 선택", Checkbox:"체크박스",
      Select:"단일 선택", MultiSelect:"다중 선택", Slider:"슬라이더", Button:"제출 및 후속 질문",
      Text:"텍스트", Column:"세로 배치", Row:"가로 배치", Reveal:"조건부 표시",
      Card: "카드", Tabs: "탭", Metric: "핵심 수치",
      Chart: "막대 차트", Diagram: "다이어그램", Table: "표 및 항목 편집",
      Kanban: "칸반", GuidedChoice: "추천 선택", InputForm: "입력 폼",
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
      sections: { charts: "차트 및 비교", data: "표 및 타임라인", work: "할 일 및 계획", forms: "입력폼 및 탭" },
      stages: ["진행 중", "완료"],
      title: "출시 현황",
      release: {
        topic: "출시 전 어디까지 테스트할까요?",
        options: [
          ["기본 기능", "30분 안에 로그인과 결제를 확인합니다. 환불은 제외합니다."],
          ["핵심 경로", "반나절 동안 결제와 환불, 계정 복구를 확인합니다."],
          ["전체 회귀 테스트", "모든 기기와 예외 상황을 확인합니다. 출시가 이틀 늦어집니다."],
        ],
        speed: "속도", coverage: "검증 범위",
        basis: "예시 추정치입니다. 시간이 짧을수록 속도 점수가, 시나리오가 많을수록 검증 범위 점수가 높습니다.",
        questions: ["어떤 기기에서 문제가 생길 가능성이 큰가요?", "환불 테스트를 병행할 수 있나요?", "어떤 경우에 배포를 되돌리나요?"],
      },
      form:{title:"출시 의견",name:"이름",note:"에이전트에게 전달할 메모",singleChoice:"배포 방식",singleOptions:["점진적 배포","전체 배포"],choice:"포함할 기능",options:["다크 모드","CSV 내보내기"],approved:"검토 준비 완료",submit:"제출 체험",tabsTitle:"인터랙티브 입력폼",inputTab:"입력폼",choiceTab:"간단한 선택"},
      goalLabel: "사전 신청",
      goalNote: "지난주 대비 +16%",
      budgetLabel: "남은 예산",
      budgetValue: "₩420만",
      budgetNote: "계획대로 진행", budgetDetail: "전체 예산의 42%",
      weeklyChart: "주간 진행량",
      chartDays: ["월", "수", "금"],
      chartUnit: "건",
      teamSpend: "월별 지출",
      teamA: "디자인",
      teamB: "운영",
      milestones: "주요 일정",
      milestone1: "초안 정리",
      milestone2: "정식 오픈",
      readyTitle: "다음 일정",
      readyBody: "12월 18일에 사전 신청자에게 초대장을 보냅니다.",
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
      estimateTitle: "인쇄 비용 (천 원)",
    },
  },
};
