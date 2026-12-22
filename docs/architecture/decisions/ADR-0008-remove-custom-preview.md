# ADR-0008: 답변에서 HTML/CSS/JS 맞춤 미리보기를 완전히 제거한다

- Status: accepted
- Decision date: 2026-12-19
- Supersedes: ADR-0005
- Superseded by: none
- Current document: [Intelligent UI를 기준으로 한 사용자 경험 중심의 제한적 조합](../04-context.md)

## 결정 기록
<!-- am: {"id":"AM-3a418d4c-66bd-47d0-b02a-2cf7436c8cb8","paths":["plugin/shared/preview-document.ts","plugin/shared/engine.ts","plugin/shared/authoring.ts","plugin/client/preview.tsx","plugin/client/isolated-preview","plugin/scripts/build-preview.mjs"]} -->

**confirmed/historical**

### 결정

사용자는 3차 R&D에서 일부 표현력을 잃더라도 HTML/CSS/JS 맞춤 미리보기를 완전히 제거하는 방향을 선택했다.
제품은 모델이 작성한 독립 문서를 채팅이나 작업 패널에서 실행하지 않는다.
모델 안내만 숨기거나 설정으로 끄는 데 그치지 않고 실행 경로와 전용 번들도 제거한다.
기존 자료의 보존은 실행기 보존과 구별한다. 이 결정은 사용자가 저장한 패널을 삭제하라는 지시가 아니다.

### 배경과 대안

사진전과 빛 실험실은 서로 다른 한계를 보였다.
칸반은 화면 코드 없이도 배치 판단이 어려웠다.
빛 실험실은 한 가지 맞춤 표현과 함께 단순 계산과 재생까지 직접 작성했다.
따라서 실행기 제거만으로 표현의 적합성이나 모델의 자동 선택이 개선됐다고 볼 수 없다.

모든 동작을 대체한 다음에만 제거하는 안과 지원하지 못하는 경우에만 예외로 남기는 안을 검토했다.
사용자는 두 안 대신 컴포넌트로만 해결하는 방향을 택했다.
대체하지 못한 조작은 손실로 기록하고 해당 과제를 미통과로 남긴다. 결과를 근거로 실행기를 유지하거나 되살리지 않는다.

### 적용 범위

[대상 조절](ADR-0003-self-contained-interaction.md)과 [상태 변화 및 표시 분리](ADR-0007-shared-state-playback.md)의 목적은 유지하되 독립 문서를 대안으로 두는 부분은 이 결정으로 대체한다.
사용자가 제공한 정적 요소의 제한된 표시, 입력과 공통 수식, 단계 재생은 맞춤 문서 실행과 다르다.
[실행 격리](ADR-0004-preview-execution-boundary.md)는 제거 전 구현에 적용된다.

근거: 2026-12-19 사용자 선택 “HTML/CSS/JS 미리보기 제거 방향: 무조건 완전 제거.”
