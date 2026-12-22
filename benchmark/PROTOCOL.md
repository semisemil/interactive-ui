# README 설치 전후 벤치마크

Paseo에서 사용자가 현재 Interactive UI를 설치했을 때 얻는 기능과 응답 시간, 토큰, 비용의 차이를 측정한다.

## 환경과 입력

- Windows에서 같은 Paseo, Codex CLI, Node 버전과 같은 계정을 쓴다. 모델은 GPT-6.1 Terra, 추론은 medium, 승인 방식은 auto-review다. 실행 시각과 버전을 기록한다.
- 대조군은 플러그인 미설치, 실험군은 현재 작업트리의 Interactive UI만 설치한 기본 설정이다. 두 조건 모두 별도 임시 Paseo 홈과 인증만 준비한 CODEX_HOME을 쓰며 릴레이를 끄고 루프백에서 실행한다. Codex apps와 memories를 끈다.
- [고정 입력](results/paseo-tokens-20261221/runs.json)의 fixture.files에 있는 9개 파일을 text 그대로 같은 작업공간에 복원한다. 각 sha256을 전후로 대조한다. prompts 배열에 있는 영어 질문을 순서대로 그대로 보낸다.

| 순서 | 입력 키 | 턴 | 확인할 동작 |
| --- | --- | ---: | --- |
| 1 | plain | 1 | HTTP 401과 403의 차이, 세 문장과 두 예시, 불필요한 UI 없음 |
| 2 | inline | 1 | 네 분기 비용 비교, 차트 유무와 좌석 계산기 |
| 3 | logs | 1 | 지연과 오류 병목, 타임아웃 원인과 p95 기준별 초과 수 |
| 4 | code | 3 | 소스 근거와 세 대안 선택, 배포 체크리스트 생성, 완료 표시와 항목 추가 |

### 환경 준비 예시 (PowerShell)

벤치마크 전용 PowerShell 창을 열고 저장소 루트에서 시작한다. 설치된 Paseo CLI와 Codex CLI, 플러그인의 기존 의존성, Playwright Chromium을 사용한다. 아래 포트가 사용 중이면 비어 있는 루프백 포트 두 개로 바꾼다.

```powershell
node --version
codex --version
paseo --version
$root = Join-Path $env:TEMP ("paseo-bench-" + [guid]::NewGuid())
$workspace = Join-Path $root "workspace"
$source = Get-Content benchmark/results/paseo-tokens-20261221/runs.json -Raw -Encoding UTF8 | ConvertFrom-Json
$utf8 = [Text.UTF8Encoding]::new($false)
foreach ($file in $source.fixture.files.PSObject.Properties) {
    $path = Join-Path $workspace $file.Name
    [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path)) | Out-Null
    [IO.File]::WriteAllText($path, $file.Value.text, $utf8)
    if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $file.Value.sha256) { throw $path }
}
$plugin = Join-Path $root "plugin"
New-Item -ItemType Directory -Path $plugin | Out-Null
Get-ChildItem plugin -Exclude node_modules,tests,verification | Copy-Item -Destination $plugin -Recurse
New-Item -ItemType Junction -Path "$plugin/node_modules" -Target (Resolve-Path plugin/node_modules).Path | Out-Null
```

같은 임시 PowerShell 창에서 두 데몬을 시작한다. 실행 중에는 연결한 의존성을 변경하지 않는다.

```powershell
Get-ChildItem Env: | Where-Object Name -Match '^(PASEO_|CODEX_)' | Remove-Item
$ports = @{ before = 57837; after = 57838 }
foreach ($arm in 'before','after') {
    $dir = Join-Path $root $arm
    $env:PASEO_HOME = $dir
    $env:CODEX_HOME = Join-Path $dir 'codex'
    New-Item -ItemType Directory -Path $env:CODEX_HOME -Force | Out-Null
    Copy-Item -LiteralPath "$HOME/.codex/auth.json" -Destination $env:CODEX_HOME
    $plugins = @{}
    if ($arm -eq 'after') {
        $plugins['interactive-ui'] = @{source='directory'; path=$plugin; enabled=$true}
    }
    $config = @{
        version=1; pluginsEnabled=$true; plugins=$plugins
        daemon=@{listen="127.0.0.1:$($ports[$arm])"; relay=@{enabled=$false}}
        agents=@{providers=@{codex=@{
            command=@('codex','--disable','apps','--disable','memories')
            env=@{CODEX_HOME=$env:CODEX_HOME}
        }}}
    }
    [IO.File]::WriteAllText("$dir/config.json", ($config | ConvertTo-Json -Depth 10), $utf8)
    paseo daemon start --home $dir
    paseo plugin ls --home $dir --json
}
```

대조군 목록이 비어 있고 실험군에 interactive-ui만 running인지 확인한다. 라이브 데몬의 대화나 설정은 사용하지 않는다.

## 실행

5회 반복한다. 각 반복에서 위 순서대로 시나리오 하나씩 양쪽을 연이어 실행한다. 홀수 회는 설치 전부터, 짝수 회는 설치 후부터 시작한다. 동시에 요청하지 않는다. 조건과 시나리오마다 새 최상위 대화를 만들고 code의 후속 두 턴만 같은 대화를 쓴다. 총 40세션 60턴이다.

각 턴은 `paseo run --provider codex --model gpt-6.1-terra --thinking medium --mode auto-review --cwd <workspace> --no-wait --json <question>` 또는 `paseo send <id> <question> --no-wait --json` 시작부터 `paseo wait <id> --json`이 idle을 반환할 때까지 잰다. 모든 명령에서 해당 `--home`을 지정한다. 점검, 대기 간격, 브라우저 검증은 제외한다. 캐시를 조작하지 않는다.

각 세션에서 `$dir = Join-Path $root $arm`으로 홈을 선택하고 PASEO_HOME과 CODEX_HOME도 해당 조건으로 맞춘다. run 결과의 agentId로 wait와 후속 send를 호출한다. 각 턴의 시작 시각, 경과 밀리초, 반복 번호, 시나리오, 조건, agentId를 보관한다. wait 제한은 600초다.

실패와 시간 초과는 해당 조건과 턴, 원인, 부분 사용량을 기록한다. 결과를 골라 빼거나 개별 답변을 재생성하지 않는다. 누락된 턴은 0으로 계산하지 않는다. 환경 장애로 기준을 충족하지 못하면 장애를 해결하고 재측정은 새 실행으로 구분한다.

## 집계

`<home>/agents` 아래 agentId에 해당하는 JSON의 runtimeInfo.sessionId로 `<home>/codex/sessions` 아래 원본 롤아웃을 찾는다. 모델, 추론 강도, 승인 방식과 프롬프트 적용 여부를 확인한다. 각 Terra 호출의 token_usage_record를 token_count와 대조한다. 마지막 호출만 쓰지 않는다. 별도 승인 검토 모델은 제외한다.

- 세션별로 전체 턴의 시간과 호출별 입력, 캐시 입력, 출력, 비용을 합산한다. 총 토큰은 입력 + 출력이다. 캐시 입력은 입력에, 추론 토큰은 출력에 이미 포함된다.
- [표준 요금](https://developers.openai.com/api/docs/pricing#text-tokens) 기준 환산 USD = ((입력 − 캐시 입력) × 1 + 캐시 입력 × 0.05 + 출력 × 5) / 1,000,000. 기존과 같은 비교 단가이며 실제 청구액이 아니다.
- 항목별로 각 조건의 5개 값을 정렬한다. 두 번째, 세 번째, 네 번째 값이 각각 P25, 중앙값, P75다. 변화율은 반올림 전 (설치 후 / 설치 전 − 1) × 100이다.

## 실제 화면과 게시

측정 후 실험군의 임시 config.json에 `features.webUi.enabled=true`를 설정하고 `paseo daemon restart --home "$root/after"`로 적용한다. Chromium에서 실험군 원본 20개 대화를 Paseo Web으로 연다. 주소는 `http://127.0.0.1:57838/h/<serverId>/workspace/<workspaceId>`다. serverId는 실험군의 server-id 파일에서, workspaceId는 해당 에이전트 JSON에서 가져온다. 임시 실험군의 Interactive UI를 허용하고 대상 대화가 맞는지 확인한다. 마우스와 키보드로 직접 조작하고 표시 오류, 콘솔 오류, 중단과 기능별 성공 횟수를 기록한다.

- 비용은 75석, 0석, 7석을 적용한다. 답변이 명시한 기준에서 7석의 연간 증가액은 2,016달러다.
- 로그는 초기값, 드래그 중 7개 위치, 마우스를 놓은 뒤, Home과 End, 630, 1200, 1450 ms 각각의 경계와 한 단계 아래까지 17회 확인한다. 목표 좌표 대신 실제 표시값을 사용한다. 엔드포인트별 48건의 최근접 순위 p95는 140, 220, 410, 630, 1200, 1450 ms다. 기준을 엄격히 초과한 수와 비교한다.
- 코드 대안을 선택하고 패널의 두 저장 버전과 실제 표시를 확인한다. 기존 TTL 가드만 완료하고 p95 부하 검증을 배치 활성화 앞에 추가했는지, 다른 항목이 유지되는지 별도로 판정한다.

README.md와 README.ko.md의 기존 표를 같은 결과로 교체한다. 행은 일반 질문, 비용 비교, 로그 분석, 코드 검토와 배포 계획 순서다. 설치 후 답변 형식은 시나리오 옆에 명사구로 표시한다. 나머지 열은 응답 시간(초), 총 토큰, API 환산 비용(USD)이다. 섹션 제목은 벤치마크로 하고, 시나리오별로 구분 열에 설치 전, 설치 후, 변화율을 세 행으로 나누어 표시한다. 초와 변화율은 소수 셋째 자리까지, 비용은 소수 여덟째 자리까지 표시한다. 환경, 모델, 측정 기준은 명사구로 정리하고 측정 데이터와 비용 산정 기준을 링크한다.

## 종료

실행이 중단된 경우에도 이번 실행에서 만든 임시 홈만 대상으로 한다.

```powershell
foreach ($arm in 'before','after') {
    $dir = Join-Path $root $arm
    paseo daemon stop --home $dir
    Remove-Item -LiteralPath "$dir/codex/auth.json" -ErrorAction SilentlyContinue
    Test-Path -LiteralPath "$dir/codex/auth.json"  # False 확인
}
```
