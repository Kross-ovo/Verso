#!/usr/bin/env bash
# Manual deployment from a dedicated Ubuntu checkout. Never reset local edits.
set -Eeuo pipefail
# Tracked source files must be readable by the unprivileged container user.
umask 022

die() { printf 'Verso: %s\n' "$*" >&2; exit 1; }

compose() {
    docker compose -p verso --env-file .env -f compose.yaml "$@"
}

update_source() {
    [[ $(git branch --show-current) == main ]] || die '请使用独立的 main 分支工作目录。'
    local pending head target
    pending=$(git status --porcelain --untracked-files=normal)
    [[ -z $pending ]] || die '存在本地更改或未跟踪的文件，已停止。请先检查 git status。'

    head=$(git rev-parse HEAD)
    GIT_TERMINAL_PROMPT=0 git fetch --no-tags origin refs/heads/main:refs/remotes/origin/main
    target=$(git rev-parse refs/remotes/origin/main)
    git merge-base --is-ancestor "$head" "$target" || die '本机历史与 origin/main 不一致，已停止。'
    if [[ $head != "$target" ]]; then
        git merge --ff-only --no-overwrite-ignore "$target"
        if ! git diff --quiet "$head" "$target" -- deploy.sh; then
            # Start the new script under a fresh lock, including its own checks.
            exec 9>&-
            exec ./deploy.sh
        fi
    fi
    printf 'Verso · main · %s\n' "$(git rev-parse --short HEAD)"
}

prepare_uploads() {
    local current=$1 ready volumes
    local -a helper=(docker run --rm --network none --mount "type=bind,src=$PWD/uploads,dst=/app/uploads")
    local -a legacy=()
    ready=$(git rev-parse --git-path verso-uploads-ready)
    [[ ! -L uploads ]] || die 'uploads 不能是符号链接。'
    if [[ ! -e uploads ]]; then
        [[ ! -e $ready ]] || die '已部署的 uploads 目录缺失，请先恢复上传文件。'
        mkdir -m 0750 uploads
        # Keep the deployer as owner. Only the new directory needs the app group.
        "${helper[@]}" --user 0:0 verso:local sh -ec \
            'chgrp 10001 /app/uploads && chmod 2770 /app/uploads'
    fi
    [[ -d uploads ]] || die 'uploads 必须是目录。'

    # Keep the old volume intact. Never reimport deleted images on future updates.
    if [[ ! -e $ready ]]; then
        volumes=$(docker volume ls -q --filter name=verso_uploads)
        if grep -Fxq verso_uploads <<<"$volumes"; then
            legacy=(--mount type=volume,src=verso_uploads,dst=/legacy,readonly,volume-nocopy)
            # Pause the old writer only after the image has been built.
            if [[ -n $current ]]; then docker stop "$current" >/dev/null; fi
        fi
    fi
    if ! "${helper[@]}" "${legacy[@]}" verso:local python backend/prepare_uploads.py \
        || ! touch "$ready"; then
        if [[ ${#legacy[@]} -gt 0 && -n $current ]]; then
            docker start "$current" >/dev/null || die '启动旧容器失败，请检查容器状态。'
        fi
        die '上传目录检查或迁移失败。请检查 uploads 的权限和文件冲突。'
    fi
}

main() {
    local script current previous=''
    script=$(readlink -f -- "${BASH_SOURCE[0]}")
    cd -- "$(dirname -- "$script")"
    [[ -f .env && -r .env && -s .env ]] || die '缺少可读的 .env，请按 .env.example 配置。'
    # Compose normally gives the invoking shell priority over --env-file.
    unset DATABASE_URL ADMIN_USERNAME ADMIN_PASSWORD_HASH SITE_URL APP_PORT
    export VERSO_TAG=local
    for tool in git flock docker; do
        command -v "$tool" >/dev/null || die "缺少 $tool"
    done
    exec 9>"$(git rev-parse --git-path verso-deploy.lock)"
    flock -n 9 || die '另一次部署正在进行中。'
    docker compose version >/dev/null
    docker info >/dev/null
    compose config --quiet
    update_source

    compose config --quiet
    current=$(compose ps -q app)
    if [[ -n $current ]]; then
        previous=$(docker inspect -f '{{.Image}}' "$current")
        docker image tag "$previous" verso:previous
    fi

    # Build while the previous application is still serving requests.
    compose build app
    prepare_uploads "$current"
    if ! compose up -d --no-build --wait --wait-timeout 100 app; then
        if [[ -n $previous ]]; then
            echo '新版本启动失败，尝试恢复上一次运行的镜像。' >&2
            VERSO_TAG=previous compose up -d --no-build --wait --wait-timeout 100 app \
                || die '恢复失败，请检查 docker compose -p verso logs app。'
        fi
        die '部署失败，请检查容器日志与配置。'
    fi
    echo 'Verso 已通过健康检查。'
    compose port app 8000
}

main "$@"
