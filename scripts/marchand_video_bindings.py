"""Resolve video selections from approved public inputs, never previous output."""
import json
import re
from functools import lru_cache
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parents[1]
VIDEO_FIELDS = ('videoUrl', 'videoLabel', 'videoProvider', 'videoId')
PUBLIC_FIELDS = {'inventoryId', 'key', *VIDEO_FIELDS}


def literal_video_parts(url):
    parsed = urlsplit(url or '')
    host = (parsed.hostname or '').lower()
    if parsed.scheme != 'https' or parsed.username or parsed.password:
        raise ValueError('Video sources require an absolute HTTPS URL')
    if host in ('youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'):
        clip = parsed.path.strip('/').split('/')[0] if host == 'youtu.be' else parse_qs(parsed.query).get('v', [''])[0]
        if not re.fullmatch(r'[A-Za-z0-9_-]{11}', clip):
            raise ValueError('YouTube URL requires an exact video ID')
        return 'youtube', clip
    if host in ('nhl.com', 'www.nhl.com'):
        if parsed.path.startswith('/news/'):
            return 'article', ''
        match = re.search(r'(?<!\d)(\d{13})/?$', parsed.path)
        if '/video/' not in parsed.path or not match:
            raise ValueError('NHL game/article IDs are not playable video clip IDs')
        return 'nhl', match.group(1)
    raise ValueError('Unsupported video source host')


def validate_binding(binding):
    if set(binding) != PUBLIC_FIELDS:
        raise ValueError('Video bindings must contain only approved public fields')
    if any(not isinstance(binding[k], str) for k in ('key', *VIDEO_FIELDS)):
        raise ValueError('Video binding values must be public strings')
    if type(binding['inventoryId']) is not int or binding['inventoryId'] < 1 or not binding['key'] or not binding['videoLabel']:
        raise ValueError('Video binding requires an artifact identity and public label')
    provider, clip = literal_video_parts(binding['videoUrl'])
    if provider == 'article':
        # The approved binding supplies the separately reviewed recap-to-clip resolution.
        if binding['videoProvider'] != 'nhl' or not re.fullmatch(r'\d{13}', binding['videoId']):
            raise ValueError('Recap source requires an explicitly approved NHL clip binding')
    elif (provider, clip) != (binding['videoProvider'], binding['videoId']):
        raise ValueError('Video URL and selected provider/clip ID differ')


def load_bindings(path=None):
    data = json.loads(Path(path or ROOT / 'data/marchand-public-videos.json').read_text())
    if set(data) != {'schema_version', 'records'} or data['schema_version'] != 1:
        raise ValueError('Unexpected or private video-binding metadata')
    bindings = {}
    keys = set()
    for binding in data['records']:
        validate_binding(binding)
        aid = binding['inventoryId']
        if aid in bindings or binding['key'] in keys:
            raise ValueError('Duplicate video-binding artifact identity')
        bindings[aid] = binding
        keys.add(binding['key'])
    return bindings


@lru_cache(maxsize=1)
def default_bindings():
    return load_bindings()


def require_coverage(records, bindings):
    ids = [r['inventoryId'] for r in records]
    if len(set(ids)) != len(ids) or set(ids) != set(bindings):
        raise ValueError('Approved video bindings must cover exactly every active artifact')
    for record in records:
        if record['key'] != bindings[record['inventoryId']]['key']:
            raise ValueError('Video binding belongs to another artifact key')


def synchronize_video(record, fields, bindings=None):
    bindings = default_bindings() if bindings is None else bindings
    binding = bindings.get(record['inventoryId'])
    if not binding or binding['key'] != record['key']:
        raise ValueError('Missing approved video binding for this artifact')
    validate_binding(binding)
    label = 'Goal Video' if record['sourceSheet'] == 'Goals & Games' else 'Video URL'
    matches = [f for f in fields if f['label'] == label]
    if len(matches) != 1:
        raise ValueError('Source video field must be unique')
    field = matches[0]
    value, target = field.get('value') or '', field.get('url') or ''
    literal = value if value.startswith('https://') else ''
    if literal and target and literal != target:
        raise ValueError('Source video literal and hyperlink targets conflict')
    url = literal or target
    if not url or url != binding['videoUrl']:
        raise ValueError('Canonical video source differs from approved binding; previous site values cannot supply it')
    # Source display labels remain in canonical sourceData; public labels come from the approved projection.
    record.update({key: binding[key] for key in VIDEO_FIELDS})
