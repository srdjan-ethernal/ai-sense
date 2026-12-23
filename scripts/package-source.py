from pathlib import Path
import zipfile

root = Path(__file__).resolve().parents[1]
output = root.parents[1] / 'outputs' / 'AI_Sense_v0.1.zip'
excluded = {'.git', '.data', '.openai', '.sites-runtime', '.wrangler', 'node_modules', '__pycache__'}
with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as archive:
    for source in sorted(root.rglob('*')):
        relative = source.relative_to(root)
        if not source.is_file() or any(part in excluded for part in relative.parts):
            continue
        archive.write(source, Path('AI_Sense_v0.1') / relative)
with zipfile.ZipFile(output) as archive:
    assert archive.testzip() is None
    names = archive.namelist()
    assert 'AI_Sense_v0.1/server.mjs' in names
    assert 'AI_Sense_v0.1/README.md' in names
    assert not any('/.data/' in name or '/.git/' in name for name in names)
print(f'Packaged {len(names)} files: {output.name} ({output.stat().st_size:,} bytes)')
