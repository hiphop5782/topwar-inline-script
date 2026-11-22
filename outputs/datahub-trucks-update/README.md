# 트럭 병력 정보 → 크로스 TOP100 데이터 통합

## 적용

1. `src/main/java/com/hacademy/datahub/service/CrossPvpTop100Service.java` 교체
2. `src/main/java/com/hacademy/datahub/web/IngestController.java` 교체
3. 백엔드 빌드 후 재배포
4. 업데이트된 `topwar-allinone.user.js` 설치 후 게임 새로고침
5. 트럭 수집 시작: 업로드 대기 인원이 10명이 될 때마다 자동 전송, 정상 종료·중지 시 남은 인원 전송
6. 전송 실패 시 조사 중단. 페이지를 닫지 않고 `서버 업로드`를 누르면 대기 기록 재시도

이 패키지는 교체할 소스 파일만 포함합니다. 앞서 수정한 구형 rankingPower 처리도 포함합니다.

## 저장 및 GitHub 게시

- 신규 API: `POST /api/v1/trucks/players`
- 인증: 기존 DataHub API 키와 X-Scanner-Id 사용
- 저장 파일: 기존 `cross-pvp/top100.json`
- 게시 데이터셋: 기존 `cross-pvp-top100`
- 기존 GitHub destination 설정을 그대로 사용하므로 별도 트럭 destination 설정은 필요하지 않습니다.
- 서버 접수 뒤 기존 GitHub 게시 스케줄러가 업로드합니다. 접수 성공과 GitHub 게시 완료는 별개입니다.
- 1~1000명까지 UID 기준으로 병종별 최신 기록을 병합합니다.
- Cross PVP 랭킹 순위와 대표 전투력은 유지하고, 해당 병종의 편성·전투력·조사시각을 갱신합니다.
- 트럭 업로드는 동일 UID·병종의 전투력이 높은 기록을 보존합니다. 동률일 때 최신 조사시각을 사용합니다. Cross PVP 업로드 자체의 최신시각 병합 규칙은 유지합니다.
- 트럭에서 처음 확인된 유저는 Cross PVP 순위 및 rankingPower 없이 추가됩니다.

## 전송 형식

```json
{
  "version": 1,
  "source": "truck-scanner",
  "collectedAt": "2026-11-20T00:00:00Z",
  "results": [{
    "uid": "123456789",
    "username": "example",
    "serverId": 3800,
    "collectedAt": "2026-11-20T00:00:00Z",
    "branches": {
      "army": null,
      "navy": {
        "power": 390000000,
        "totalArmy": 20,
        "collectedAt": "2026-11-20T00:00:00Z",
        "source": "truck",
        "powerSource": "truck-visible",
        "formations": [{
          "formationId": null,
          "mechaId": null,
          "heroes": [{ "id": 240, "level": 120 }],
          "armyById": { "20103": 20 },
          "armyList": [{ "pos": 1, "armyId": 20103, "armyNum": 20 }],
          "totalArmy": 20
        }]
      },
      "air": null
    }
  }]
}
```

`results`와 `mappedResults`는 서버 저장 시 함께 생성·병합합니다. 트럭 API 요청에는 results만 보냅니다.
UID·병종·병력 정보가 없거나 여러 편성이 섞인 기록은 조사기에서 제외 건수로 표시합니다.
접속 정보는 기존 Cross 조사기와 같은 로컬스토리지 설정을 공유합니다.
제외 영웅 이름 목록은 `unified/src/features/trucks/hero-filter.js`에 있습니다. 한 명이라도 포함되면 해당 부대 전체를 제외합니다.
확인된 영웅 ID/이름 대응표 또는 상세창 이름을 사용하며, 이름도 ID 대응도 없는 영웅은 `영웅미확인`으로 집계하고 전송하지 않습니다. 제외 영웅 전체의 ID 대응표는 아직 확보하지 못했습니다.
10명은 유효한 미전송 UID 수입니다. 동일 유저의 여러 병종은 한 명으로 계산합니다. 같은 UID·병종에서 낮은 전투력은 추가 전송하지 않습니다.
브라우저 메모리에 대기 기록을 유지하므로 전송 실패 후 페이지를 새로고침하면 대기 기록이 사라집니다. 필요하면 JSON 저장을 사용하세요.

## 검증 범위

백엔드 두 파일 컴파일, 부분 업로드·기존 유저/병종/랭킹 유지·이전 기록 차단·중복 재전송·초기 저장 검증 완료.
조사기 포함 자동 테스트 23개 통과. 전체 제외 이름 검증, 10명 배치·잔여 전송·실패 재시도·최고 전투력 보존을 검증했습니다. 실제 게임의 트럭 UID 필드와 운영 서버/GitHub 연결은 배포 후 확인이 필요합니다.
