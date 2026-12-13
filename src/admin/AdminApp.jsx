import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ADMIN_CONFIG_FILES,
  coerceScalarValue,
  prettyJson,
  setValueAtPath,
} from './adminConfigRegistry.js';

const GROUP_ORDER = [
  'Game & Economy',
  'Farming & Vehicles',
  'Player & Combat',
  'World & Engine',
];

function isHexColor(str) {
  return typeof str === 'string' && /^#[0-9a-fA-F]{6}$/.test(str.trim());
}

function getObjectTitle(obj, keyName) {
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    const label = obj.name || obj.label || obj.id;
    if (label && String(label) !== String(keyName)) {
      return `${keyName} — ${label}`;
    }
  }
  return String(keyName);
}

function matchesSearch(key, value, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  if (String(key).toLowerCase().includes(q)) return true;
  if (value === null || value === undefined) return false;
  if (typeof value !== 'object') return String(value).toLowerCase().includes(q);
  try {
    return JSON.stringify(value).toLowerCase().includes(q);
  } catch {
    return false;
  }
}

function ScalarInput({ label, value, pathSegments, onUpdate }) {
  if (typeof value === 'boolean') {
    return (
      <label className="adm-field adm-field-bool">
        <span className="adm-field-label">{label}</span>
        <span className="adm-toggle">
          <input
            type="checkbox"
            checked={value}
            onChange={(e) => onUpdate(pathSegments, e.target.checked)}
          />
          <span className="adm-toggle-text">{value ? 'Enabled (true)' : 'Disabled (false)'}</span>
        </span>
      </label>
    );
  }

  if (typeof value === 'number') {
    return (
      <label className="adm-field">
        <span className="adm-field-label">{label}</span>
        <input
          className="adm-input adm-input-num"
          type="number"
          step="any"
          value={Number.isFinite(value) ? value : 0}
          onChange={(e) => {
            if (e.target.value === '' || e.target.value === '-') return;
            onUpdate(pathSegments, coerceScalarValue(e.target.value, value));
          }}
        />
      </label>
    );
  }

  if (isHexColor(value)) {
    return (
      <label className="adm-field">
        <span className="adm-field-label">{label}</span>
        <div className="adm-color-row">
          <input
            className="adm-color-swatch"
            type="color"
            value={value}
            onChange={(e) => onUpdate(pathSegments, e.target.value)}
          />
          <input
            className="adm-input"
            type="text"
            value={value}
            onChange={(e) => onUpdate(pathSegments, e.target.value)}
          />
        </div>
      </label>
    );
  }

  return (
    <label className="adm-field">
      <span className="adm-field-label">{label}</span>
      <input
        className="adm-input"
        type="text"
        value={value === null ? 'null' : String(value ?? '')}
        placeholder={value === null ? 'null' : ''}
        onChange={(e) => onUpdate(pathSegments, coerceScalarValue(e.target.value, value))}
      />
    </label>
  );
}

function ConfigNodeEditor({ value, pathSegments, fieldFilter, depth = 0, onUpdate }) {
  if (value === null || typeof value !== 'object') {
    return (
      <ScalarInput
        label={pathSegments[pathSegments.length - 1] || 'value'}
        value={value}
        pathSegments={pathSegments}
        onUpdate={onUpdate}
      />
    );
  }

  if (Array.isArray(value)) {
    const allScalar = value.every((item) => item === null || typeof item !== 'object');
    if (allScalar) {
      return (
        <div className="adm-array-scalars">
          {value.map((item, idx) => (
            <ScalarInput
              key={idx}
              label={`[${idx}]`}
              value={item}
              pathSegments={[...pathSegments, idx]}
              onUpdate={onUpdate}
            />
          ))}
        </div>
      );
    }

    const filteredItems = value
      .map((item, idx) => ({ item, idx }))
      .filter(({ item, idx }) => matchesSearch(idx, item, fieldFilter));

    return (
      <div className="adm-array-cards">
        {filteredItems.length === 0 ? (
          <div className="adm-empty-hint">No entries match "{fieldFilter}".</div>
        ) : (
          filteredItems.map(({ item, idx }) => {
            const title = getObjectTitle(item, `#${idx + 1}`);
            const badgeBits = [];
            if (item?.price !== undefined) badgeBits.push(`🪙 ${item.price}`);
            if (item?.unlockLevel !== undefined) badgeBits.push(`Lv.${item.unlockLevel}`);
            if (item?.maxStack !== undefined) badgeBits.push(`Stack ${item.maxStack}`);
            return (
              <details key={idx} className="adm-card" open={filteredItems.length <= 6 || Boolean(fieldFilter)}>
                <summary className="adm-card-summary">
                  <span>{title}</span>
                  {badgeBits.length > 0 ? (
                    <span className="adm-card-badges">{badgeBits.join(' · ')}</span>
                  ) : null}
                </summary>
                <div className="adm-card-body">
                  <ConfigNodeEditor
                    value={item}
                    pathSegments={[...pathSegments, idx]}
                    fieldFilter=""
                    depth={depth + 1}
                    onUpdate={onUpdate}
                  />
                </div>
              </details>
            );
          })
        )}
      </div>
    );
  }

  const entries = Object.entries(value).filter(([k, v]) => matchesSearch(k, v, fieldFilter));
  const scalarEntries = entries.filter(([, v]) => v === null || typeof v !== 'object');
  const complexEntries = entries.filter(([, v]) => v !== null && typeof v === 'object');

  return (
    <div className="adm-object-block">
      {scalarEntries.length > 0 ? (
        <div className="adm-scalar-grid">
          {scalarEntries.map(([k, v]) => (
            <ScalarInput
              key={k}
              label={k}
              value={v}
              pathSegments={[...pathSegments, k]}
              onUpdate={onUpdate}
            />
          ))}
        </div>
      ) : null}

      {complexEntries.map(([k, v]) => {
        const title = getObjectTitle(v, k);
        const countLabel = Array.isArray(v) ? `${v.length} items` : `${Object.keys(v).length} keys`;
        return (
          <details
            key={k}
            className="adm-section"
            open={depth === 0 || complexEntries.length <= 4 || Boolean(fieldFilter)}
          >
            <summary className="adm-section-summary">
              <span>{title}</span>
              <span className="adm-count-pill">{countLabel}</span>
            </summary>
            <div className="adm-section-body">
              <ConfigNodeEditor
                value={v}
                pathSegments={[...pathSegments, k]}
                fieldFilter={Array.isArray(v) ? fieldFilter : ''}
                depth={depth + 1}
                onUpdate={onUpdate}
              />
            </div>
          </details>
        );
      })}

      {entries.length === 0 ? (
        <div className="adm-empty-hint">No fields match "{fieldFilter}".</div>
      ) : null}
    </div>
  );
}

export function AdminApp() {
  const [filesMap, setFilesMap] = useState({});
  const [savedRawMap, setSavedRawMap] = useState({});
  const [rawDraftMap, setRawDraftMap] = useState({});
  const [selectedPath, setSelectedPath] = useState(ADMIN_CONFIG_FILES[0].path);
  const [fileSearch, setFileSearch] = useState('');
  const [fieldFilter, setFieldFilter] = useState('');
  const [editorMode, setEditorMode] = useState('visual'); // 'visual' | 'raw'
  const [loading, setLoading] = useState(true);
  const [savingPath, setSavingPath] = useState(null);
  const [banner, setBanner] = useState(null);

  const showBanner = useCallback((text, isError = false) => {
    setBanner({ text, isError });
  }, []);

  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 4000);
    return () => clearTimeout(t);
  }, [banner]);

  const loadAllConfigs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/__wildland_admin/configs', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Unable to load configs.');
      }
      const nextFiles = {};
      const nextSavedRaw = {};
      const nextDraftRaw = {};
      for (const entry of data.files) {
        const formatted = prettyJson(entry.content);
        nextFiles[entry.path] = entry.content;
        nextSavedRaw[entry.path] = formatted;
        nextDraftRaw[entry.path] = formatted;
      }
      setFilesMap(nextFiles);
      setSavedRawMap(nextSavedRaw);
      setRawDraftMap(nextDraftRaw);
      showBanner(`Loaded ${data.files.length} game config & data files from disk.`);
    } catch (err) {
      showBanner(err?.message || 'Failed to load config files.', true);
    } finally {
      setLoading(false);
    }
  }, [showBanner]);

  useEffect(() => {
    loadAllConfigs();
  }, [loadAllConfigs]);

  const dirtyPaths = useMemo(() => {
    const out = new Set();
    for (const meta of ADMIN_CONFIG_FILES) {
      const p = meta.path;
      if (rawDraftMap[p] !== undefined && rawDraftMap[p] !== savedRawMap[p]) {
        out.add(p);
      }
    }
    return out;
  }, [rawDraftMap, savedRawMap]);

  const rawParseStatus = useMemo(() => {
    const raw = rawDraftMap[selectedPath] ?? '';
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        return { valid: false, error: 'Root value must be a JSON object or array.' };
      }
      return { valid: true, error: '' };
    } catch (err) {
      return { valid: false, error: err?.message || 'Invalid JSON syntax' };
    }
  }, [rawDraftMap, selectedPath]);

  const saveSingleFile = useCallback(
    async (filePath) => {
      const raw = rawDraftMap[filePath];
      if (!raw) return false;
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (err) {
        showBanner(`Fix JSON syntax in ${filePath}: ${err.message}`, true);
        return false;
      }
      setSavingPath(filePath);
      try {
        const res = await fetch('/__wildland_admin/configs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ file: filePath, content: parsed }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Failed to save config.');
        }
        const formatted = data.rawText || prettyJson(parsed);
        setFilesMap((prev) => ({ ...prev, [filePath]: parsed }));
        setSavedRawMap((prev) => ({ ...prev, [filePath]: formatted }));
        setRawDraftMap((prev) => ({ ...prev, [filePath]: formatted }));
        showBanner(`Saved ${filePath} to disk.`);
        return true;
      } catch (err) {
        showBanner(err?.message || `Could not save ${filePath}`, true);
        return false;
      } finally {
        setSavingPath(null);
      }
    },
    [rawDraftMap, showBanner]
  );

  const saveAllModified = useCallback(async () => {
    const targets = [...dirtyPaths];
    if (targets.length === 0) return;
    let savedCount = 0;
    for (const p of targets) {
      const ok = await saveSingleFile(p);
      if (ok) savedCount += 1;
    }
    if (savedCount === targets.length) {
      showBanner(`Saved all ${savedCount} modified config file(s) to disk.`);
    }
  }, [dirtyPaths, saveSingleFile, showBanner]);

  const revertSingleFile = useCallback(
    (filePath) => {
      const savedRaw = savedRawMap[filePath];
      if (!savedRaw) return;
      setFilesMap((prev) => ({ ...prev, [filePath]: JSON.parse(savedRaw) }));
      setRawDraftMap((prev) => ({ ...prev, [filePath]: savedRaw }));
      showBanner(`Reverted unsaved changes in ${filePath}.`);
    },
    [savedRawMap, showBanner]
  );

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (dirtyPaths.has(selectedPath)) {
          saveSingleFile(selectedPath);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dirtyPaths, saveSingleFile, selectedPath]);

  const handleVisualUpdate = useCallback(
    (pathSegments, nextValue) => {
      setFilesMap((prev) => {
        const updated = setValueAtPath(prev[selectedPath], pathSegments, nextValue);
        setRawDraftMap((rawPrev) => ({
          ...rawPrev,
          [selectedPath]: prettyJson(updated),
        }));
        return { ...prev, [selectedPath]: updated };
      });
    },
    [selectedPath]
  );

  const handleRawChange = useCallback(
    (nextRaw) => {
      setRawDraftMap((prev) => ({ ...prev, [selectedPath]: nextRaw }));
      try {
        const parsed = JSON.parse(nextRaw);
        if (parsed && typeof parsed === 'object') {
          setFilesMap((prev) => ({ ...prev, [selectedPath]: parsed }));
        }
      } catch {
        // Keep typing smoothly while JSON is temporarily invalid
      }
    },
    [selectedPath]
  );

  const handleFormatRaw = useCallback(() => {
    try {
      const parsed = JSON.parse(rawDraftMap[selectedPath] || '');
      const formatted = prettyJson(parsed);
      setRawDraftMap((prev) => ({ ...prev, [selectedPath]: formatted }));
      setFilesMap((prev) => ({ ...prev, [selectedPath]: parsed }));
    } catch (err) {
      showBanner(`Cannot format invalid JSON: ${err.message}`, true);
    }
  }, [rawDraftMap, selectedPath, showBanner]);

  const handleExportBundle = useCallback(() => {
    const bundle = {
      exportedAt: new Date().toISOString(),
      files: filesMap,
    };
    const blob = new Blob([prettyJson(bundle)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wildland-configs-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showBanner('Exported full WildLand config bundle.');
  }, [filesMap, showBanner]);

  const filteredConfigs = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    if (!q) return ADMIN_CONFIG_FILES;
    return ADMIN_CONFIG_FILES.filter(
      (f) =>
        f.label.toLowerCase().includes(q) ||
        f.path.toLowerCase().includes(q) ||
        f.group.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q)
    );
  }, [fileSearch]);

  const activeMeta = useMemo(
    () => ADMIN_CONFIG_FILES.find((f) => f.path === selectedPath) || ADMIN_CONFIG_FILES[0],
    [selectedPath]
  );

  const gameDevUrl =
    typeof window !== 'undefined'
      ? `${window.location.protocol}//${window.location.hostname}:5173/`
      : 'http://localhost:5173/';

  return (
    <div className="adm-shell">
      <header className="adm-topbar">
        <div className="adm-brand">
          <span className="adm-brand-icon">⚙️</span>
          <div>
            <h1>WildLand Config &amp; Admin Studio</h1>
            <p className="adm-brand-sub">
              Standalone Config Manager (`npm run admin`) · {ADMIN_CONFIG_FILES.length} Game Config &amp; Data Files
            </p>
          </div>
        </div>
        <div className="adm-topbar-actions">
          <button type="button" className="adm-btn adm-btn-secondary" onClick={loadAllConfigs} disabled={loading}>
            ↻ Reload Disk
          </button>
          <button type="button" className="adm-btn adm-btn-secondary" onClick={handleExportBundle}>
            ⬇️ Export All
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-primary"
            disabled={dirtyPaths.size === 0 || Boolean(savingPath)}
            onClick={saveAllModified}
          >
            💾 Save All ({dirtyPaths.size})
          </button>
          <a className="adm-btn adm-btn-link" href={gameDevUrl} target="_blank" rel="noreferrer">
            🎮 Open Game
          </a>
        </div>
      </header>

      {banner ? (
        <div id="admin-studio-banner" className={`adm-banner ${banner.isError ? 'is-error' : 'is-ok'}`} role="status">
          {banner.text}
        </div>
      ) : null}

      <div className="adm-workspace">
        <aside className="adm-sidebar" aria-label="Config Files Explorer">
          <div className="adm-sidebar-search">
            <input
              id="admin-file-search"
              className="adm-input"
              type="search"
              placeholder="Search config files..."
              value={fileSearch}
              onChange={(e) => setFileSearch(e.target.value)}
            />
          </div>
          <nav className="adm-file-groups">
            {GROUP_ORDER.map((group) => {
              const items = filteredConfigs.filter((f) => f.group === group);
              if (items.length === 0) return null;
              return (
                <div key={group} className="adm-group">
                  <div className="adm-group-title">{group}</div>
                  {items.map((meta) => {
                    const isSelected = meta.path === selectedPath;
                    const isDirty = dirtyPaths.has(meta.path);
                    return (
                      <button
                        key={meta.path}
                        type="button"
                        data-config-path={meta.path}
                        className={`adm-file-btn${isSelected ? ' is-active' : ''}`}
                        onClick={() => {
                          setSelectedPath(meta.path);
                          setFieldFilter('');
                        }}
                      >
                        <span className="adm-file-icon">{meta.icon}</span>
                        <span className="adm-file-text">
                          <span className="adm-file-name">
                            {meta.label}
                            {isDirty ? <span className="adm-dirty-dot" title="Unsaved changes">●</span> : null}
                          </span>
                          <span className="adm-file-path">{meta.path}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </nav>
        </aside>

        <main className="adm-editor">
          <div className="adm-editor-header">
            <div>
              <div className="adm-editor-title-row">
                <span className="adm-editor-icon">{activeMeta.icon}</span>
                <h2>{activeMeta.label}</h2>
                <code className="adm-path-pill">{activeMeta.path}</code>
                <span className={`adm-status-pill ${dirtyPaths.has(selectedPath) ? 'is-dirty' : 'is-clean'}`}>
                  {dirtyPaths.has(selectedPath) ? 'Unsaved Changes' : 'Saved on Disk'}
                </span>
              </div>
              <p className="adm-editor-desc">{activeMeta.description}</p>
            </div>

            <div className="adm-editor-controls">
              <div className="adm-mode-switch" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={editorMode === 'visual'}
                  className={`adm-mode-btn${editorMode === 'visual' ? ' is-active' : ''}`}
                  onClick={() => setEditorMode('visual')}
                >
                  🧩 Visual Form
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={editorMode === 'raw'}
                  className={`adm-mode-btn${editorMode === 'raw' ? ' is-active' : ''}`}
                  onClick={() => setEditorMode('raw')}
                >
                  {`{ } Raw JSON`}
                </button>
              </div>
              <button
                id="admin-revert-btn"
                type="button"
                className="adm-btn adm-btn-secondary"
                disabled={!dirtyPaths.has(selectedPath)}
                onClick={() => revertSingleFile(selectedPath)}
              >
                ↩ Revert
              </button>
              <button
                id="admin-save-btn"
                type="button"
                className="adm-btn adm-btn-primary"
                disabled={!dirtyPaths.has(selectedPath) || !rawParseStatus.valid || savingPath === selectedPath}
                onClick={() => saveSingleFile(selectedPath)}
              >
                {savingPath === selectedPath ? 'Saving...' : '💾 Save File'}
              </button>
            </div>
          </div>

          {loading ? (
            <div className="adm-loading">Loading WildLand configuration files...</div>
          ) : editorMode === 'visual' ? (
            <div className="adm-visual-pane">
              <div className="adm-field-toolbar">
                <input
                  id="admin-field-filter"
                  className="adm-input"
                  type="search"
                  placeholder={`Filter keys or items inside ${activeMeta.label}...`}
                  value={fieldFilter}
                  onChange={(e) => setFieldFilter(e.target.value)}
                />
                {!rawParseStatus.valid ? (
                  <span className="adm-json-badge is-invalid">⚠️ Raw JSON invalid — fix in Raw JSON tab</span>
                ) : null}
              </div>
              <ConfigNodeEditor
                value={filesMap[selectedPath]}
                pathSegments={[]}
                fieldFilter={fieldFilter}
                onUpdate={handleVisualUpdate}
              />
            </div>
          ) : (
            <div className="adm-raw-pane">
              <div className="adm-raw-toolbar">
                <span className={`adm-json-badge ${rawParseStatus.valid ? 'is-valid' : 'is-invalid'}`}>
                  {rawParseStatus.valid ? '✓ Valid JSON' : `✕ ${rawParseStatus.error}`}
                </span>
                <button type="button" className="adm-btn adm-btn-secondary" onClick={handleFormatRaw}>
                  ✨ Format JSON
                </button>
              </div>
              <textarea
                id="admin-raw-textarea"
                className="adm-raw-textarea"
                spellCheck={false}
                value={rawDraftMap[selectedPath] ?? ''}
                onChange={(e) => handleRawChange(e.target.value)}
              />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
