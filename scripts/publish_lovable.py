"""Publish the exact GitHub main commit after Lovable Git sync catches up."""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

PROJECT = '03d26285-f32f-457c-bdfe-b9b17be007d2'
BASE = f'https://api.lovable.dev/v1/projects/{PROJECT}'


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def request(method, path, key, payload=None):
    data = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(BASE + path, data=data, method=method, headers={
        'Lovable-API-Key': key, 'Accept': 'application/json', 'Content-Type': 'application/json',
    })
    opener = urllib.request.build_opener(NoRedirect())
    try:
        with opener.open(req, timeout=30) as response:
            return json.load(response)
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f'Lovable API returned HTTP {exc.code}. Check permissions and deployment status before retrying.') from None


def publish(key, sha, api=request, sleep=time.sleep):
    if not key:
        raise RuntimeError('Configure the LOVABLE_API_KEY GitHub Actions secret with projects:write scope.')
    if not re.fullmatch(r'[0-9a-f]{40}', sha or ''):
        raise RuntimeError('Expected a full GitHub commit SHA.')
    for attempt in range(40):
        project = api('GET', '', key)
        if project.get('latest_commit_sha') == sha:
            break
        if attempt < 39:
            sleep(3)
    else:
        raise RuntimeError('Lovable Git sync has not reached the expected commit. Publish was not started.')
    # POST is not idempotent. Never automatically retry it.
    deployment = api('POST', '/publish', key, {})
    deployment_id = deployment.get('id', '')
    if not re.fullmatch(r'[a-zA-Z0-9_-]+', deployment_id):
        raise RuntimeError('Publish response has no valid deployment ID. Check Lovable status before retrying.')
    for _ in range(150):
        status = deployment.get('status')
        if status == 'completed':
            print(f'Published {sha}; deployment {deployment_id}.')
            return
        if status == 'error':
            raise RuntimeError(f"Deployment {deployment_id} failed ({deployment.get('error_class') or 'unknown'}). Check Lovable.")
        sleep(2)
        deployment = api('GET', f'/publish/{deployment_id}', key)
    raise RuntimeError(f'Deployment {deployment_id} has not finished. Check its status before retrying.')


if __name__ == '__main__':
    try:
        publish(os.environ.get('LOVABLE_API_KEY'), os.environ.get('EXPECTED_COMMIT'))
    except (RuntimeError, OSError, ValueError) as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
