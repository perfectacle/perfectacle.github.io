---
name: dependencies
description: npm 의존성·pnpm·Node·GitHub Actions 버전을 추가하거나 올릴 때, 또는 Renovate PR 이 실패했을 때. 7일 쿨다운, lockfile, TypeScript 6/7 병행 구성.
---

# 의존성

이 스킬이 DEP-01, DEP-02 의 정본이다. 평소 업데이트는 Renovate 가 PR 로 올리고 CI 가 통과하면 자동 머지된다(`renovate.json`). 사람이나 에이전트가 직접 손대는 것은 새 의존성 추가와 Renovate PR 이 실패했을 때다. 기존 의존성을 직접 올리지 않는다. Renovate PR 에서만 렌더 결과 비교(`output-diff`)가 돌아서, 직접 올리면 렌더가 조용히 바뀌어도 못 잡는다. 급하면 Renovate 대시보드 이슈에서 해당 업데이트를 체크해 바로 PR 을 만들게 한다.

## 절차 — 의존성 추가·변경

1. **설치한다** — `pnpm add --save-exact <pkg>`(개발용이면 `-D`). `pnpm-workspace.yaml` 의 쿨다운이 7일 안 된 버전을 알아서 건너뛴다.
   완료: `package.json` 에 정확한 버전이 들어갔다.
2. **peer 를 확인한다** — `pnpm peers check`.
   완료: "No peer dependency issues found".
3. **깨끗한 설치로 검증한다** — `rm -rf node_modules && pnpm install --frozen-lockfile` 후 CI 와 같은 검사를 돌린다([site-code 절차 4](../site-code/SKILL.md#절차)).
   완료: 전부 통과.

## 절차 — `audit` 이 새 advisory 로 실패했을 때

`audit`(`scripts/audit.ts`)은 수정 버전이 나온 high·critical advisory 중 그 변경이 새로 들여온 것으로만 실패한다. base 커밋(PR 은 base, main push 는 직전 커밋, 수동 실행은 main)에 이미 있던 advisory 는 경고로만 찍는다. 그것까지 막으면 하나라도 자동으로 못 고칠 때 나머지를 고치는 PR 까지 전부 멈춘다. 수정 버전이 아직 없는 advisory 는 경고로만 찍는다: 어떤 PR 로도 고칠 수 없는데 의존성 PR 을 전부 막기 때문이다. 대신 `audit.yml` 이 `audit` 라벨 이슈를 열어 두고, 수정 버전이 나온 날 수정 PR 을 연다. `audit` 은 의존성 파일(`package.json`·`pnpm-lock.yaml`·`pnpm-workspace.yaml`)이 base 와 다를 때만 돌고, 이미 있던 advisory 는 매일 06:00 KST 의 `audit.yml` 이 자동으로 고친다. 로컬의 `pnpm run audit` 은 `AUDIT_BASE` 를 주지 않으면 base 와 비교하지 않고 전부 검사한다. 사람·에이전트는 아래 경우에만 손댄다.

1. **자동 수정을 먼저 본다** — 열린 `automation/audit-fix` PR 이 있으면 그 PR 이 머지되기를 기다린다. 없고 기다릴 수 없으면 `gh workflow run audit.yml` 로 바로 돌린다.
   완료: `automation/audit-fix` PR 이 열렸거나, `audit` 라벨 이슈가 열렸다.
2. **이슈가 열렸을 때만 손으로 고친다** — 이슈는 수정 버전이 아직 없거나, 같은 메이저 안에 없거나, 설치가 안 될 때만 열린다. 수정 버전이 아직 없으면 영향 여부만 이슈에 적고 기다린다(검사는 막지 않는다). 나머지는 메이저를 올리거나, 실행되지 않는 코드면 예외로 둔다. 브랜치는 [git-workflow](../git-workflow/SKILL.md) 절차 0 부터 따른다.
   완료: 새 커밋의 `audit` 이 통과하고, 다음 `audit.yml` 실행이 이슈를 닫는다.

자동 수정(`.github/scripts/audit-fix.mjs`)이 하는 일: 쿨다운 안에서 lockfile 을 갱신하고, 안 되면 같은 메이저의 수정 버전을 `overrides` 로 고정하고 advisory 가 사라졌는지 다시 확인한다(수정 버전이 없는 advisory 는 고정하지 않는다). 그 버전이 쿨다운 안이면 advisory 를 달아 `minimumReleaseAgeExclude` 에 넣고([DEP-01](#dep-01--7일-쿨다운) 예외), 쿨다운이 지난 예외는 지운다. 커밋은 GitHub API 로 만들어 GitHub 이 서명한다. `GITHUB_TOKEN` 으로 연 PR 은 워크플로를 트리거하지 않으므로 CI 는 `workflow_dispatch` 로 돌린다.

## 규칙

### DEP-01 — 7일 쿨다운

릴리스된 지 7일이 지난 버전만 쓴다. pnpm(`minimumReleaseAge: 10080`)과 Renovate(`minimumReleaseAge: 7 days`) 양쪽에 걸려 있고, CI 의 frozen 설치도 lockfile 의 모든 항목(간접 의존성 포함)을 다시 검사해 7일 안 된 버전이 있으면 `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION` 으로 실패한다.

- 이유: 공급망 공격은 대개 배포 직후 며칠 안에 발견·회수된다.
- 예외는 보안 수정 하나다. Renovate 는 취약점 PR 에 쿨다운을 적용하지 않는다(`vulnerabilityAlerts`). pnpm 쪽은 그 버전을 `pnpm-workspace.yaml` 의 `minimumReleaseAgeExclude` 에 넣어야 설치되고, `minimumReleaseAgeExcludePrune` 이 lockfile 이 더 쓰지 않는 항목을 지운다. 예외는 취약점 수정 버전에만, 근거(advisory 링크)를 PR 에 적고 넣는다.
- `audit` 잡이 새 advisory 로 실패하면 [위 절차](#절차--audit-이-새-advisory-로-실패했을-때)를 따른다. 수정 버전이 없는 advisory 는 `audit` 을 실패시키지 않으니, `audit` 라벨 이슈에 영향 여부를 적어 둔다.
- GitHub Actions 도 같은 기준이다. 액션은 커밋 SHA 로 고정하고 `# vX.Y.Z` 주석을 단다(Renovate 가 둘 다 올린다). docker 이미지(actionlint)는 digest 로, pipx 로 도는 zizmor 는 잡 env 의 `ZIZMOR` 한 곳에 `==` 버전으로 두고 `renovate.json` 의 customManager 가 올린다(캐시 키와 실행이 같은 값을 읽는다).

### DEP-02 — lockfile

`package.json` 을 바꾸면 lockfile 도 같이 바뀌어야 하고 `pnpm install --frozen-lockfile` 이 통과해야 한다.

- 충돌이 나면 main 의 lockfile 을 가져와(`git checkout origin/main -- pnpm-lock.yaml`) `pnpm install` 로 다시 만든다. 손으로 고치지 않는다.
- pnpm 은 엄격 격리라 코드가 import 하는 패키지는 직접 의존성이어야 한다. 다른 패키지를 통해 우연히 보이는 것(phantom)에 기대면 pnpm 버전이 바뀔 때 깨진다(실제로 `jiti`, `sharp` 에서 있었다).

## 참고

- **astro 는 묶어서 올린다**: `astro`·`@astrojs/*` 는 Renovate 가 한 PR 로 묶는다. `astro.config.ts` 가 `@astrojs/markdown-remark` 를 직접 import 하므로 따로 올리면 마크다운 처리기 버전이 어긋난다.
- **TypeScript**: `tsc` 는 네이티브 TS 7(`@typescript/native` 라는 별칭으로 설치한 `npm:typescript@7.x`), `typescript` 라는 이름은 TS 6 API 호환 패키지(`npm:@typescript/typescript6`)다. typescript-eslint 와 astro check 가 TS 7 에서 빠진 컴파일러 API 를 쓰기 때문이다. `typescript` 를 7 로 올리지 않는다. 두 도구가 TS 7 을 지원한다고 릴리스 노트에 밝히면 하나로 합친다.
- **쓰는 패키지를 선언하지 않은 업스트림**: `pnpm-workspace.yaml` 의 `packageExtensions` 로 메꾼다. 안 메꾸면 pnpm 이 그 peer 를 그래프의 아무 버전으로 채워, lockfile maintenance 한 번에 런타임이 깨질 수 있다(`@astrojs/astro2tsx` 의 `@emnapi/runtime` 이 2.x beta 로 채워져 `@astrojs/check` 가 로드되지 않았다).
- **`astro check` 는 `@astrojs/check` 로드 실패를 통과로 끝낸다**: 에러만 찍고 exit 0 이다. 그래서 `pnpm check` 는 `scripts/check-astro-deps.ts` 로 두 패키지를 먼저 불러 실패를 드러낸다. 이 단계를 빼지 않는다.
- **Renovate PR 이 실패했을 때**: CI 로그로 원인을 찾아 같은 브랜치에 커밋해 고친다. `output-diff` 가 실패했다면 업데이트로 렌더 결과가 바뀐 것이다. 차이를 보고 의도된 변화면 사람이 머지하고, 아니면 고친다([ci](../ci/SKILL.md)).
- **pnpm·Node 버전**은 `package.json` 의 `packageManager`(해시 포함)와 `.node-version` 이 정한다. corepack 으로 활성화한다(`corepack enable pnpm`). `.tool-versions` 는 로컬 asdf 가 같은 Node 를 고르게 하는 사본이라 `.node-version` 과 늘 같은 값이어야 한다(Renovate 가 「node.js」 PR 하나로 함께 올린다).
