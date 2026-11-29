# TopWar All-in-One UI

기존에 동작하던 스크립트의 수집·자동화 로직을 변경하지 않고 하나의 Tampermonkey
파일과 통합 UI에서 사용할 수 있도록 연결합니다.

## 원칙

- `worldmap-scanner-latest.js`는 원본 그대로 메인 런타임으로 포함합니다.
- 통합 UI는 기존 버튼과 `TOPWAR`, `REALPOWER` API를 DOM 컴포넌트에 연결합니다.
- 별도 도구는 원본 코드를 번들에 보관하고, 도구 탭에서 선택할 때만 실행합니다.
- 수집 형식, 서버 이동, 업로드, 재시도 알고리즘은 통합 UI에서 재작성하지 않습니다.

## 포함 도구

- 서버전 개인랭킹: 바깥 화면에서 자동 진입, 전체 목록 CSV 다운로드, 완료 후 원래 화면 복귀
- 풀스캔 공동 조사: BE의 원본 `allServers` 전체를 별도 큐에서 묶음 배정하며, 시즌·역할·직접 입력 서버 필터를 적용하지 않습니다. 기본 배정은 3개이고 설정 탭에서 변경합니다. `/api/v1/full-scan/work`, `/heartbeat`, `/release` API가 필요하며 기존 로더는 그대로 사용합니다.
- 월드맵, 도시 보상, 도둑, TOP100, 보상 추적
- 캐릭터 판매·영웅 조사
- Cross PVP TOP100
- CQ26 설원 열차
- Kartz 랭킹
- HT Chip
- 영웅 이미지 추출
- SSC2 에너지 방어·맘모스 방어·열차 멤버
- 길드 공헌도

## 빌드

```powershell
npm install
npm run build
```

빌드는 기존 통합판과 함께 다음 두 파일을 생성합니다.

- `dist/topwar-loader.user.js`: 한 번 설치하는 작은 로더. `document-start`에 웹소켓을 후킹하고 GitHub Raw에서 최신 본체를 불러옵니다.
- `dist/topwar-runtime.js`: GitHub에 올리는 본체. 기능을 수정한 뒤 빌드하고 이 파일을 같은 브랜치에 업로드하면 게임 새로고침 때 반영됩니다.

기본 원격 경로는 `hiphop5782/topwar-inline-script` 저장소의 `codex/cq26-merit-exporter` 브랜치입니다.
다른 배포 브랜치나 커밋을 사용하려면 `npm run build -- --ref main`처럼 지정합니다.

로더를 설치할 때 기존 `TopWar All-in-One UI`와 단독 수집 스크립트는 꺼서 중복 실행을 방지하세요.
로더는 본체를 기다리는 동안 최대 512개/8 MiB의 초기 패킷을 보관하고, 준비된 본체에 넘깁니다.
본체 다운로드가 실패하면 화면에 재시도 버튼을 표시하며, 일부 코드가 이미 실행됐다면 새로고침을 안내합니다.
로더는 페이지 권한으로 지정된 브랜치의 최신 코드를 실행하며, 로컬에 본체를 캐시하지 않습니다.

개발 시 `src/loader/early-socket.js`는 초기 후킹, `src/loader/remote-loader.js`는 본체 다운로드를 담당합니다.
원본 스캐너 파일은 수정하지 않고 빌드 단계에서 원격 본체의 소켓 초기화 부분만 연결 코드로 바꿉니다.

권장 설치 파일:

```text
dist/topwar-loader.user.js
```

Tampermonkey에 위 로더 하나만 설치합니다. 기존 메인 기능은 `조사` 탭에서 그대로
사용하고, 다른 원본 도구는 `도구` 탭에서 `불러오기` 또는 `실행`을 누릅니다.

`npm run build:prototype`은 이전 UI 탐색 실험용 빌드이며 실제 통합판이 아닙니다.
