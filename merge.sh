#!/bin/bash
LOG=/tmp/compose/merge-log.txt
ROOT_FILES='^(package\.json|package-lock\.json|tsconfig\.json|eslint\.config\.js|vite\.config\.ts|index\.html)$'
declare -a ORDER=(
 "a:lighting:src/t_119c6975:13f0410"
 "b:quality:src/t_757faf3f:0bc31b0"
 "c:interaction:src/t_f59e3451:ffbc9d8"
 "d:audio:src/t_53218f28:558f63a"
 "e:koi-fix:src/t_bf2e6e5e/wt/t_bf2e6e5e:a57eb1a"
 "f:blind-decay:src/t_18c2100b:9550498"
 "g:wave-ness:src/t_b0a47d0a:688eec9"
 "h:render:src/t_18e966ea:40d975a"
 "i:water-redo:src/t_99054f5f:0c7241e"
)
for entry in "${ORDER[@]}"; do
  IFS=: read -r step name ref tip <<< "$entry"
  echo "[$step] $name <- $ref ($tip)" | tee -a $LOG
  if ! git merge --no-edit "$ref" >> $LOG 2>&1; then
    files=$(git diff --name-only --diff-filter=U)
    echo "  CONFLICT in: $files" | tee -a $LOG
    shared=$(echo "$files" | grep -E "$ROOT_FILES" || true)
    if [ -n "$shared" ]; then
      echo "  SHARED-ROOT CONFLICT: $shared — STOPPING" | tee -a $LOG
      exit 2
    fi
    git checkout --theirs $files && git add $files && git commit --no-edit >> $LOG 2>&1 \
      && echo "  resolved (theirs=module owner) and committed" | tee -a $LOG \
      || { echo "  RESOLUTION FAILED" | tee -a $LOG; exit 3; }
  else
    echo "  clean" | tee -a $LOG
  fi
done
echo "ALL MERGES DONE" | tee -a $LOG
