// ==UserScript==
// @name         ani-rss 订阅助手
// @namespace    ani-rss
// @version      3.1.0
// @description  在 bangumi.tv 条目页快速订阅 / 合集下载到 ani-rss
// @author       ani-rss
// @match        https://bgm.tv/subject/*
// @match        https://bangumi.tv/subject/*
// @match        https://chii.in/subject/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addStyle
// @connect      localhost
// @connect      127.0.0.1
// @connect      *
// @run-at       document-end
// ==/UserScript==

(() => {
  'use strict';

  // ==================== 持久化配置 ====================

  const KEYS = { server: 'aniRssServer', apiKey: 'aniRssApiKey' };
  const DEFAULT_SERVER = 'http://127.0.0.1:7789';

  function getServer() { return GM_getValue(KEYS.server, DEFAULT_SERVER); }
  function getApiKey() { return GM_getValue(KEYS.apiKey, ''); }

  // ==================== API ====================

  function api(path, body) {
    const headers = { 'Content-Type': 'application/json' };
    const apiKey = getApiKey();
    if (apiKey) headers['x-api-key'] = apiKey;
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'POST', url: getServer() + path, headers: headers,
        data: body ? JSON.stringify(body) : undefined, timeout: 15000,
        onload: (res) => {
          try {
            const json = JSON.parse(res.responseText);
            if (json.code >= 200 && json.code < 300) resolve(json);
            else reject(new Error(json.message || '请求失败'));
          } catch (e) { reject(new Error('响应解析失败')); }
        },
        onerror: () => reject(new Error('无法连接 ani-rss: ' + getServer())),
        ontimeout: () => reject(new Error('连接超时')),
      });
    });
  }

  function getSubjectId() {
    const m = window.location.pathname.match(/\/subject\/(\d+)/);
    return m ? m[1] : null;
  }

  // ==================== Toast ====================

  function toast(msg, type) {
    const bg = type === 'error' ? '#f56c6c' : '#67c23a';
    const el = document.createElement('div');
    el.textContent = msg;
    Object.assign(el.style, {
      position: 'fixed', top: '20px', left: '50%', transform: 'translateX(-50%)',
      background: bg, color: '#fff', padding: '10px 24px', borderRadius: '6px',
      zIndex: '999999', fontSize: '14px', boxShadow: '0 2px 12px rgba(0,0,0,0.15)',
      transition: 'opacity 0.3s',
    });
    document.body.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, 2500);
  }

  function escHtml(s) {
    if (!s) return '';
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ==================== 设置面板 ====================

  function showSettings() {
    const overlay = document.createElement('div');
    overlay.innerHTML = `
      <div class="anirss-overlay" id="anirss-settings-overlay">
        <div class="anirss-settings">
          <h3>ani-rss 设置</h3>
          <label>服务器地址 <input id="anirss-server" type="text" placeholder="${DEFAULT_SERVER}" value="${escHtml(getServer())}"></label>
          <label>API Key <input id="anirss-apikey" type="text" placeholder="在 ani-rss 配置中复制" value="${escHtml(getApiKey())}"></label>
          <div class="anirss-btns">
            <button id="anirss-cancel" class="anirss-btn">取消</button>
            <button id="anirss-save" class="anirss-btn anirss-primary">保存</button></div></div></div>`;
    document.body.appendChild(overlay);
    overlay.querySelector('#anirss-cancel').onclick = () => overlay.remove();
    overlay.querySelector('#anirss-save').onclick = () => {
      GM_setValue(KEYS.server, overlay.querySelector('#anirss-server').value.trim() || DEFAULT_SERVER);
      GM_setValue(KEYS.apiKey, overlay.querySelector('#anirss-apikey').value.trim());
      overlay.remove();
    };
    overlay.querySelector('#anirss-settings-overlay').onclick = (e) => {
      if (e.target === e.currentTarget) overlay.remove();
    };
  }

  // ==================== 匹配标签对话框 ====================

  function showMatchDialog(state, onConfirm) {
    const overlay = document.createElement('div');
    overlay.className = 'anirss-overlay';
    const regexList = state.selectedSubgroup.regexList || [];
    const options = [...regexList.map(a => [...a]), []];

    let html = `
      <div class="anirss-dialog anirss-match-dialog">
        <div class="anirss-dialog-header"><span>选择匹配规则</span><span class="anirss-dialog-close">&times;</span></div>
        <div class="anirss-body">
          <div class="anirss-step-label">字幕组: <strong>${escHtml(state.selectedSubgroup.group)}</strong></div>
          <div class="anirss-match-group">`;

    for (let i = 0; i < options.length; i++) {
      const items = options[i];
      const value = JSON.stringify(items.map(it => it.regex));
      const checked = i === options.length - 1;
      html += `<label class="anirss-match-option">
        <input type="radio" name="anirss-match" value="${escHtml(value)}" ${checked ? 'checked' : ''}>
        <span class="anirss-match-labels">`;
      if (items.length) {
        for (const item of items) html += `<span class="anirss-tag anirss-tag-match">${escHtml(item.label)}</span>`;
      } else {
        html += `<span class="anirss-tag anirss-tag-all">全部</span>`;
      }
      html += `</span></label>`;
    }

    html += `</div></div>
        <div class="anirss-foot">
          <button id="anirss-match-cancel" class="anirss-btn">取消</button>
          <button id="anirss-match-ok" class="anirss-btn anirss-primary">确定</button></div></div>`;

    overlay.innerHTML = html;
    document.body.appendChild(overlay);
    overlay.querySelector('.anirss-dialog-close').onclick = () => overlay.remove();
    overlay.querySelector('#anirss-match-cancel').onclick = () => overlay.remove();
    overlay.querySelector('#anirss-match-ok').onclick = () => {
      const checked = overlay.querySelector('input[name="anirss-match"]:checked');
      state.selectedMatch = checked ? checked.value : '[]';
      overlay.remove(); onConfirm();
    };
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  }

  // ==================== 合集预览对话框 ====================

  function showBdPreviewDialog(collectionInfo) {
    const overlay = document.createElement('div');
    overlay.className = 'anirss-overlay';
    overlay.innerHTML = `
      <div class="anirss-dialog anirss-preview-dialog">
        <div class="anirss-dialog-header"><span>BD合集预览</span><span class="anirss-dialog-close">&times;</span></div>
        <div class="anirss-body" id="anirss-bd-preview-body">
          <div class="anirss-loading">加载中...</div>
        </div>
        <div class="anirss-foot" style="justify-content:space-between">
          <span id="anirss-bd-preview-count"></span>
          <button id="anirss-bd-preview-close" class="anirss-btn">关闭</button>
        </div>
      </div>`;

    document.body.appendChild(overlay);
    overlay.querySelector('.anirss-dialog-close').onclick = () => overlay.remove();
    overlay.querySelector('#anirss-bd-preview-close').onclick = () => overlay.remove();
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });

    api('/api/bdPreviewCollection', collectionInfo)
      .then(res => {
        const items = res.data || [];
        const episodes = items.filter(it => it.episode != null);
        const extras = items.filter(it => it.episode == null);

        let html = '';
        if (episodes.length) {
          html += `<div style="margin-bottom:12px;"><b>正片 (${episodes.length})</b></div>
            <div class="anirss-preview-table-wrap" style="max-height:300px;margin-bottom:16px;">
            <table class="anirss-preview-table">
              <thead><tr><th width="300">标题</th><th width="280">重命名</th><th width="60">集数</th><th width="90">大小</th></tr></thead>
              <tbody>${episodes.map(it => `<tr>
                <td><span class="anirss-cell-text">${escHtml(it.title || '')}</span></td>
                <td><span class="anirss-cell-text">${escHtml(it.reName || '')}</span></td>
                <td>${it.episode != null ? it.episode : ''}</td>
                <td>${escHtml(it.size || '')}</td>
              </tr>`).join('')}</tbody>
            </table></div>`;
        }
        if (extras.length) {
          html += `<div style="margin-bottom:12px;"><b style="color:#909399;">Extra (${extras.length})</b></div>
            <div class="anirss-preview-table-wrap" style="max-height:200px;">
            <table class="anirss-preview-table">
              <thead><tr><th width="300">标题</th><th width="280">重命名</th><th width="90">大小</th></tr></thead>
              <tbody>${extras.map(it => `<tr>
                <td><span class="anirss-cell-text">${escHtml(it.title || '')}</span></td>
                <td><span class="anirss-cell-text">${escHtml(it.reName || '')}</span></td>
                <td>${escHtml(it.size || '')}</td>
              </tr>`).join('')}</tbody>
            </table></div>`;
        }
        overlay.querySelector('#anirss-bd-preview-body').innerHTML = html;
        overlay.querySelector('#anirss-bd-preview-count').textContent = `共 ${items.length} 项 (正片 ${episodes.length} + Extra ${extras.length})`;
      })
      .catch(e => {
        overlay.querySelector('#anirss-bd-preview-body').innerHTML = `<div class="anirss-error">${escHtml(e.message)}</div>`;
      });
  }

  // ==================== RSS 预览对话框 ====================

  function showPreviewDialog(ani) {
    const overlay = document.createElement('div');
    overlay.className = 'anirss-overlay';
    overlay.innerHTML = `
      <div class="anirss-dialog anirss-preview-dialog">
        <div class="anirss-dialog-header"><span>预览</span><span class="anirss-dialog-close">&times;</span></div>
        <div class="anirss-body" id="anirss-preview-body">
          <div class="anirss-loading">加载中...</div>
        </div>
        <div class="anirss-foot" style="justify-content:space-between">
          <span id="anirss-preview-count"></span>
          <button id="anirss-preview-close" class="anirss-btn">关闭</button>
        </div>
      </div>`;

    document.body.appendChild(overlay);
    overlay.querySelector('.anirss-dialog-close').onclick = () => overlay.remove();
    overlay.querySelector('#anirss-preview-close').onclick = () => overlay.remove();
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });

    api('/api/previewAni', ani)
      .then(res => {
        const data = res.data || {};
        const items = data.items || [];

        let html = `<div class="anirss-preview-table-wrap" style="max-height:450px;">
          <table class="anirss-preview-table">
            <thead><tr>
              <th width="300">标题</th><th width="280">重命名</th>
              <th width="90">字幕组</th><th width="70">集数</th>
              <th width="70">本地</th><th width="90">大小</th>
            </tr></thead>
            <tbody>${items.map(it => `<tr>
              <td><span class="anirss-cell-text">${escHtml(it.title || '')}</span></td>
              <td><span class="anirss-cell-text">${escHtml(it.reName || '')}</span></td>
              <td>${escHtml(it.subgroup || '')}</td>
              <td>${it.episode != null ? it.episode : ''}</td>
              <td><span class="anirss-tag-sm ${!it.local ? 'anirss-tag-info' : ''}">${it.local ? '是' : '否'}</span></td>
              <td>${escHtml(it.size || '')}</td>
            </tr>`).join('')}</tbody>
          </table></div>`;

        if (data.omitList && data.omitList.length) {
          html += `<div class="anirss-alert-warning">缺少集数: ${data.omitList.slice(0, 10).join('、')}</div>`;
        }
        overlay.querySelector('#anirss-preview-body').innerHTML = html;
        overlay.querySelector('#anirss-preview-count').textContent = '共 ' + items.length + ' 项';
      })
      .catch(e => {
        overlay.querySelector('#anirss-preview-body').innerHTML = `<div class="anirss-error">${escHtml(e.message)}</div>`;
      });
  }

  // ==================== 快速订阅 ====================

  function openQuickSubscribe() {
    const id = getSubjectId();
    if (!id) { toast('无法获取番剧 ID', 'error'); return; }

    let state = {
      ani: null,
      selectedGroups: [],
      selectedMatch: '[]',
    };

    const overlay = document.createElement('div');
    overlay.className = 'anirss-overlay';
    overlay.innerHTML = `
      <div class="anirss-dialog">
        <div class="anirss-dialog-header"><span>快速订阅</span><span class="anirss-dialog-close">&times;</span></div>
        <div class="anirss-body" id="anirss-qs-body"><div class="anirss-loading">正在获取番剧信息...</div></div>
        <div class="anirss-foot" id="anirss-qs-foot"></div>
      </div>`;
    document.body.appendChild(overlay);

    const bodyEl = overlay.querySelector('#anirss-qs-body');
    const footEl = overlay.querySelector('#anirss-qs-foot');

    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
    overlay.querySelector('.anirss-dialog-close').onclick = () => overlay.remove();

    // Step 1: 获取 BGM 信息
    api('/api/getAniBySubjectId?id=' + id)
      .then(res => {
        state.ani = res.data;
        // Step 2: 获取 Mikan 映射
        bodyEl.innerHTML = '<div class="anirss-loading">正在查找 Mikan 对应条目...</div>';
        api('/api/quickSubscribe?id=' + id)
          .then(r => {
            const mikanUrl = r.data;
            if (!mikanUrl) {
              bodyEl.innerHTML = '<div class="anirss-error">未找到 Mikan 映射，请先在 ani-rss 中刷新映射数据</div>';
              footEl.innerHTML = `<button class="anirss-btn" onclick="this.closest('.anirss-overlay').remove()">关闭</button>`;
              return;
            }
            // Step 3: 获取字幕组列表
            bodyEl.innerHTML = '<div class="anirss-loading">正在获取字幕组列表...</div>';
            api('/api/mikanGroup?url=' + encodeURIComponent(mikanUrl))
              .then(g => {
                renderQuickGroups(bodyEl, footEl, g.data || []);
              })
              .catch(e => {
                bodyEl.innerHTML = `<div class="anirss-error">${escHtml(e.message)}</div>`;
                footEl.innerHTML = `<button class="anirss-btn" onclick="this.closest('.anirss-overlay').remove()">关闭</button>`;
              });
          })
          .catch(e => {
            bodyEl.innerHTML = `<div class="anirss-error">${escHtml(e.message)}</div>`;
            footEl.innerHTML = `<button class="anirss-btn" onclick="this.closest('.anirss-overlay').remove()">关闭</button>`;
          });
      })
      .catch(e => {
        bodyEl.innerHTML = `<div class="anirss-error">${escHtml(e.message)}</div>`;
        footEl.innerHTML = `<button class="anirss-btn" onclick="this.closest('.anirss-overlay').remove()">关闭</button>`;
      });

    function renderQuickGroups(body, foot, groups) {
      if (!groups.length) {
        body.innerHTML = '<div class="anirss-empty">未找到字幕组</div>';
        foot.innerHTML = `<button class="anirss-btn" onclick="this.closest('.anirss-overlay').remove()">关闭</button>`;
        return;
      }

      state.selectedGroups = [];

      body.innerHTML = `
        <div class="anirss-step-label">勾选字幕组 — <strong>${escHtml(state.ani.title || '')}</strong></div>
        <div class="anirss-hint" style="text-align:left;margin-bottom:8px;">第一个勾选的为主 RSS，其余为备用 RSS</div>
        <div id="anirss-quick-groups"></div>`;
      foot.innerHTML = `
        <button class="anirss-btn" onclick="this.closest('.anirss-overlay').remove()">取消</button>
        <button id="anirss-quick-confirm" class="anirss-btn anirss-primary" disabled>确定 (0)</button>`;

      const confirmBtn = foot.querySelector('#anirss-quick-confirm');

      const groupsEl = body.querySelector('#anirss-quick-groups');
      let html = '';
      for (let i = 0; i < groups.length; i++) {
        const g = groups[i];
        const label = g.label || '';
        const updateDay = g.updateDay || '';
        const tags = (g.tags || []).slice(0, 8);
        const gid = 'qg-' + i;

        html += `
          <div class="anirss-group-row" data-group='${escHtml(JSON.stringify(g))}' data-index="${i}">
            <div class="anirss-group-titlebar">
              <label class="anirss-group-check">
                <input type="checkbox" class="anirss-group-cb" data-index="${i}">
              </label>
              <span class="anirss-group-label">${escHtml(label)}</span>
              ${updateDay ? `<span class="anirss-group-updateday">${escHtml(updateDay)}</span>` : ''}
              ${tags.map(t => `<span class="anirss-group-tag">${escHtml(t)}</span>`).join('')}
              <span class="anirss-group-actions">
                <button class="anirss-btn anirss-primary anirss-btn-sm pick-quick-group">订阅</button>
                <span class="anirss-group-order"></span>
                <span class="anirss-group-expand" id="${gid}-arrow">▶</span>
              </span>
            </div>
            <div class="anirss-group-items" id="${gid}-items" style="display:none">`;

        for (const ti of (g.items || [])) {
          html += `
              <div class="anirss-group-item">
                <div class="anirss-group-item-header">
                  <span class="anirss-group-item-name">${escHtml(ti.name || ti.title || '')}</span>
                </div>
                <div class="anirss-group-item-meta">
                  <span>${escHtml(ti.sizeStr || ti.size || '')} ${escHtml(ti.dateStr || ti.date || '')}</span>
                  <span class="anirss-group-item-actions">
                    ${ti.magnet ? `<button class="anirss-btn anirss-btn-xs copy-magnet" data-magnet="${escHtml(ti.magnet)}">复制磁力</button>` : ''}
                  </span>
                </div>
              </div>`;
        }

        html += `</div></div>`;
      }
      groupsEl.innerHTML = html;

      function updateConfirm() {
        const n = state.selectedGroups.length;
        confirmBtn.disabled = n === 0;
        confirmBtn.textContent = n ? `确定 (${n})` : '确定 (0)';
        groupsEl.querySelectorAll('.anirss-group-order').forEach(el => {
          const idx = parseInt(el.closest('.anirss-group-row').dataset.index);
          const order = state.selectedGroups.indexOf(idx);
          el.textContent = order >= 0 ? `#${order + 1}` : '';
        });
        groupsEl.querySelectorAll('.anirss-group-row').forEach(r => {
          const idx = parseInt(r.dataset.index);
          r.classList.toggle('selected', state.selectedGroups.includes(idx));
        });
      }

      groupsEl.querySelectorAll('.anirss-group-cb').forEach(cb => {
        cb.onchange = () => {
          const idx = parseInt(cb.dataset.index);
          if (cb.checked) {
            if (!state.selectedGroups.includes(idx)) state.selectedGroups.push(idx);
          } else {
            state.selectedGroups = state.selectedGroups.filter(i => i !== idx);
          }
          updateConfirm();
        };
      });

      groupsEl.querySelectorAll('.pick-quick-group').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const g = JSON.parse(btn.closest('.anirss-group-row').dataset.group);
          state.selectedSubgroup = {
            group: g.label || g.name,
            url: g.rss,
            regexList: g.regexList || [],
          };
          state.selectedMatch = '[]';
          state.standbyGroups = [];
          groupsEl.querySelectorAll('.anirss-group-row').forEach(r => r.classList.remove('selected'));
          btn.closest('.anirss-group-row').classList.add('selected');
          showMatchDialog(state, () => doRssToAni(body, foot));
        });
      });

      groupsEl.querySelectorAll('.anirss-group-titlebar').forEach(titlebar => {
        titlebar.addEventListener('click', (e) => {
          if (e.target.closest('input[type="checkbox"]') || e.target.closest('.pick-quick-group') || e.target.closest('.copy-magnet')) return;
          const arrowEl = titlebar.querySelector('.anirss-group-expand');
          const gid = arrowEl.id.replace('-arrow', '');
          const itemsEl = document.getElementById(gid + '-items');
          if (itemsEl.style.display === 'none') {
            itemsEl.style.display = 'block'; arrowEl.textContent = '▼';
          } else {
            itemsEl.style.display = 'none'; arrowEl.textContent = '▶';
          }
        });
      });

      groupsEl.querySelectorAll('.copy-magnet').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          navigator.clipboard.writeText(btn.dataset.magnet).then(() => toast('已复制磁力链接')).catch(() => {});
        });
      });

      confirmBtn.onclick = () => {
        if (!state.selectedGroups.length) return;
        const firstGroup = groups[state.selectedGroups[0]];
        state.selectedSubgroup = {
          group: firstGroup.label || firstGroup.name,
          url: firstGroup.rss,
          regexList: firstGroup.regexList || [],
        };
        state.selectedMatch = '[]';
        state.standbyGroups = state.selectedGroups.slice(1).map(i => groups[i]);
        showMatchDialog(state, () => doRssToAni(body, foot));
      };
    }

    function doRssToAni(body, foot) {
      if (!state.selectedSubgroup) return;
      body.innerHTML = '<div class="anirss-loading">正在解析 RSS...</div>';
      foot.innerHTML = '';

      const standbyRssList = (state.standbyGroups || []).map(g => ({
        label: g.label || g.name,
        url: g.rss,
        offset: 0,
      }));

      const ani = {
        ...state.ani,
        url: state.selectedSubgroup.url,
        subgroup: state.selectedSubgroup.group,
        type: 'mikan',
        bgmId: id,
        match: JSON.parse(state.selectedMatch).map(s => `{{${state.selectedSubgroup.group}}}:${s}`),
        standbyRssList: standbyRssList,
      };

      api('/api/rssToAni', ani)
        .then(res => {
          state.ani = res.data;
          state.ani.subgroup = state.selectedSubgroup.group;
          renderAniForm(body, foot);
        })
        .catch(e => {
          body.innerHTML = `<div class="anirss-error">RSS 解析失败: ${escHtml(e.message)}</div>`;
          foot.innerHTML = `<button class="anirss-btn" onclick="this.closest('.anirss-overlay').remove()">关闭</button>`;
        });
    }

    function renderAniForm(body, foot) {
      const ani = state.ani;
      if (!ani) return;

      const standbyCount = (ani.standbyRssList || []).length;
      const tmdb = ani.tmdb || {};
      const tmdbId = tmdb.id || '0';
      const tmdbName = ani.themoviedbName || '';

      body.innerHTML = `
        <div class="anirss-ani-form">
          <div class="anirss-form-item">
            <label class="anirss-form-label">标题</label>
            <div class="anirss-fw">
              <input id="anirss-ani-title" value="${escHtml(ani.title || '')}">
              <div class="anirss-form-btns">
                <button id="anirss-bgm-name" class="anirss-btn anirss-btn-sm">使用Bangumi</button>
                ${tmdbName ? `<button id="anirss-tmdb-name" class="anirss-btn anirss-btn-sm">使用TMDB</button>` : ''}
              </div>
            </div>
          </div>
          <div class="anirss-form-item">
            <label class="anirss-form-label">TMDB</label>
            <div class="anirss-fw anirss-flex-row">
              <div class="anirss-input-like anirss-flex-1">
                ${tmdbId !== '0' ? `<a href="https://www.themoviedb.org/${ani.ova ? 'movie' : 'tv'}/${tmdbId}" target="_blank" class="anirss-link">${escHtml(tmdbName)}</a>` : `<span>${escHtml(tmdbName)}</span>`}
              </div>
              <button id="anirss-tmdb-refresh" class="anirss-btn anirss-btn-sm">刷新</button>
            </div>
          </div>
          <div class="anirss-form-item">
            <label class="anirss-form-label">BgmUrl</label>
            <input id="anirss-ani-bgmurl" value="${escHtml(ani.bgmUrl || '')}">
          </div>
          <div class="anirss-form-item">
            <label class="anirss-form-label">主 RSS</label>
            <div class="anirss-fw">
              <div class="anirss-flex-row anirss-gap-4">
                <input value="${escHtml(ani.subgroup || '')}" style="width:120px" disabled>
                <input value="${escHtml(ani.url || '')}" disabled class="anirss-flex-1 anirss-mono">
              </div>
            </div>
          </div>
          ${standbyCount > 0 ? `
          <div class="anirss-form-item">
            <label class="anirss-form-label">备用 RSS</label>
            <div class="anirss-form-btns"><span class="anirss-tag">${standbyCount} 个</span></div>
          </div>` : ''}
          <div class="anirss-form-item">
            <label class="anirss-form-label">日期</label>
            <input id="anirss-ani-date" type="date" value="${escHtml(ani.releaseDate || '')}">
          </div>
          <div class="anirss-form-item">
            <label class="anirss-form-label">季</label>
            <input id="anirss-ani-season" type="number" min="0" value="${ani.season || 1}" style="width:120px">
          </div>
          <div class="anirss-form-item">
            <label class="anirss-form-label">集数偏移</label>
            <input id="anirss-ani-offset" type="number" value="${ani.offset || 0}" style="width:120px">
          </div>
          <div class="anirss-form-item">
            <label class="anirss-form-label">总集数</label>
            <input id="anirss-ani-total" type="number" value="${ani.totalEpisodeNumber || 0}" style="width:120px">
          </div>
          <div class="anirss-form-item">
            <label class="anirss-form-label">选项</label>
            <div class="anirss-check-row">
              <label class="anirss-check"><input type="checkbox" id="anirss-ani-ova" ${ani.ova ? 'checked' : ''}> 剧场版</label>
              <label class="anirss-check"><input type="checkbox" id="anirss-ani-globalExclude" ${ani.globalExclude !== false ? 'checked' : ''}> 全局排除</label>
            </div>
          </div>
          <div class="anirss-check-row">
            <label class="anirss-check"><input type="checkbox" id="anirss-ani-omit" ${ani.omit !== false ? 'checked' : ''}> 遗漏检测</label>
            <label class="anirss-check"><input type="checkbox" id="anirss-ani-downloadNew" ${ani.downloadNew ? 'checked' : ''}> 只下载最新集</label>
            <label class="anirss-check"><input type="checkbox" id="anirss-ani-message" ${ani.message !== false ? 'checked' : ''}> 通知</label>
            <label class="anirss-check"><input type="checkbox" id="anirss-ani-completed" ${ani.completed !== false ? 'checked' : ''}> 完结迁移</label>
          </div>
          <div class="anirss-form-item">
            <label class="anirss-form-label">启用</label>
            <label class="anirss-switch">
              <input type="checkbox" id="anirss-ani-enable" ${ani.enable !== false ? 'checked' : ''}>
              <span class="anirss-switch-slider"></span>
            </label>
          </div>
        </div>`;

      body.querySelector('#anirss-bgm-name').onclick = () => {
        api('/api/getBgmTitle', ani)
          .then(res => { ani.title = res.data; body.querySelector('#anirss-ani-title').value = res.data; })
          .catch(e => toast(e.message, 'error'));
      };

      const tmdbBtn = body.querySelector('#anirss-tmdb-name');
      if (tmdbBtn) {
        tmdbBtn.onclick = () => {
          if (ani.themoviedbName) {
            ani.title = ani.themoviedbName;
            body.querySelector('#anirss-ani-title').value = ani.themoviedbName;
          }
        };
      }

      body.querySelector('#anirss-tmdb-refresh').onclick = () => {
        api('/api/getThemoviedbName', ani)
          .then(res => {
            ani.themoviedbName = res.data.themoviedbName || '';
            ani.tmdb = res.data.tmdb || {};
            renderAniForm(body, foot);
          })
          .catch(e => toast(e.message, 'error'));
      };

      foot.innerHTML = `
        <button class="anirss-btn" onclick="this.closest('.anirss-overlay').remove()">取消</button>
        <button id="anirss-ani-preview-btn" class="anirss-btn">预览</button>
        <button id="anirss-ani-confirm-btn" class="anirss-btn anirss-primary">确定</button>`;

      foot.querySelector('#anirss-ani-preview-btn').onclick = () => {
        const finalAni = {
          ...ani,
          title: body.querySelector('#anirss-ani-title').value.trim(),
          bgmUrl: body.querySelector('#anirss-ani-bgmurl').value.trim(),
          releaseDate: body.querySelector('#anirss-ani-date').value,
          season: parseInt(body.querySelector('#anirss-ani-season').value) || 1,
          offset: parseInt(body.querySelector('#anirss-ani-offset').value) || 0,
          totalEpisodeNumber: parseInt(body.querySelector('#anirss-ani-total').value) || 0,
          ova: body.querySelector('#anirss-ani-ova').checked,
          globalExclude: body.querySelector('#anirss-ani-globalExclude').checked,
          omit: body.querySelector('#anirss-ani-omit').checked,
          downloadNew: body.querySelector('#anirss-ani-downloadNew').checked,
          message: body.querySelector('#anirss-ani-message').checked,
          completed: body.querySelector('#anirss-ani-completed').checked,
          enable: body.querySelector('#anirss-ani-enable').checked,
        };
        showPreviewDialog(finalAni);
      };

      foot.querySelector('#anirss-ani-confirm-btn').onclick = () => {
        const finalAni = {
          ...ani,
          title: body.querySelector('#anirss-ani-title').value.trim(),
          bgmUrl: body.querySelector('#anirss-ani-bgmurl').value.trim(),
          releaseDate: body.querySelector('#anirss-ani-date').value,
          season: parseInt(body.querySelector('#anirss-ani-season').value) || 1,
          offset: parseInt(body.querySelector('#anirss-ani-offset').value) || 0,
          totalEpisodeNumber: parseInt(body.querySelector('#anirss-ani-total').value) || 0,
          ova: body.querySelector('#anirss-ani-ova').checked,
          globalExclude: body.querySelector('#anirss-ani-globalExclude').checked,
          omit: body.querySelector('#anirss-ani-omit').checked,
          downloadNew: body.querySelector('#anirss-ani-downloadNew').checked,
          message: body.querySelector('#anirss-ani-message').checked,
          completed: body.querySelector('#anirss-ani-completed').checked,
          enable: body.querySelector('#anirss-ani-enable').checked,
        };
        if (!finalAni.title) { toast('标题不能为空', 'error'); return; }

        body.innerHTML = '<div class="anirss-loading">正在添加订阅...</div>';
        foot.innerHTML = '';
        api('/api/addAni', finalAni)
          .then(res => {
            body.innerHTML = `<div class="anirss-success">${escHtml(res.message || '订阅成功！')}</div>
              <div class="anirss-hint">可以在 ani-rss 管理页面进一步调整设置</div>`;
            foot.innerHTML = `<button class="anirss-btn anirss-primary" onclick="this.closest('.anirss-overlay').remove()">完成</button>`;
          })
          .catch(e => {
            body.innerHTML = `<div class="anirss-error">订阅失败: ${escHtml(e.message)}</div>`;
            foot.innerHTML = `<button class="anirss-btn" onclick="this.closest('.anirss-overlay').remove()">关闭</button>`;
          });
      };
    }
  }

  // ==================== 合集下载 ====================

  function openCollection() {
    const id = getSubjectId();
    if (!id) { toast('无法获取番剧 ID', 'error'); return; }

    let state = {
      ani: null,
      torrentBase64: '',
      torrentFilename: '',
    };

    const overlay = document.createElement('div');
    overlay.className = 'anirss-overlay';
    overlay.innerHTML = `
      <div class="anirss-dialog">
        <div class="anirss-dialog-header"><span>合集下载</span><span class="anirss-dialog-close">&times;</span></div>
        <div class="anirss-body" id="anirss-coll-body"><div class="anirss-loading">正在获取番剧信息...</div></div>
        <div class="anirss-foot" id="anirss-coll-foot"></div>
      </div>`;
    document.body.appendChild(overlay);

    const bodyEl = overlay.querySelector('#anirss-coll-body');
    const footEl = overlay.querySelector('#anirss-coll-foot');

    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
    overlay.querySelector('.anirss-dialog-close').onclick = () => overlay.remove();

    api('/api/getAniBySubjectId?id=' + id)
      .then(res => {
        state.ani = res.data;
        renderForm();
      })
      .catch(e => {
        bodyEl.innerHTML = `<div class="anirss-error">${escHtml(e.message)}</div>`;
        footEl.innerHTML = `<button class="anirss-btn" onclick="this.closest('.anirss-overlay').remove()">关闭</button>`;
      });

    function renderForm() {
      const ani = state.ani;
      bodyEl.innerHTML = `
        <div class="anirss-ani-form">
          <div class="anirss-step-label">合集下载 <span class="anirss-source-badge">BD</span></div>
          <div class="anirss-form-item">
            <label class="anirss-form-label">标题</label>
            <input id="anirss-coll-title" value="${escHtml(ani.title || '')}">
          </div>
          <div class="anirss-form-item">
            <label class="anirss-form-label">字幕组</label>
            <input id="anirss-coll-subgroup" value="未知字幕组">
          </div>
          <div class="anirss-form-item">
            <label class="anirss-form-label">季</label>
            <input id="anirss-coll-season" type="number" min="0" value="${ani.season || 1}" style="width:120px">
          </div>
          <div class="anirss-form-item">
            <label class="anirss-form-label">集数偏移</label>
            <input id="anirss-coll-offset" type="number" value="${ani.offset || 0}" style="width:120px">
          </div>
          <div class="anirss-form-item">
            <label class="anirss-form-label">Torrent</label>
            <div class="anirss-fw">
              <div id="anirss-torrent-info">
                ${state.torrentFilename ? `<span class="anirss-e-tag">${escHtml(state.torrentFilename)}<i class="anirss-e-close" id="anirss-torrent-clear">&times;</i></span>` : ''}
              </div>
              <input type="file" id="anirss-torrent-file" accept=".torrent" style="margin-top:6px;">
            </div>
          </div>
        </div>`;

      const fileInput = bodyEl.querySelector('#anirss-torrent-file');
      fileInput.onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        state.torrentFilename = file.name;
        const reader = new FileReader();
        reader.onload = () => {
          state.torrentBase64 = reader.result.split(',')[1];
          bodyEl.querySelector('#anirss-torrent-info').innerHTML =
            `<span class="anirss-e-tag">${escHtml(file.name)}<i class="anirss-e-close" id="anirss-torrent-clear">&times;</i></span>`;
          bodyEl.querySelector('#anirss-torrent-clear').onclick = () => {
            state.torrentFilename = '';
            state.torrentBase64 = '';
            bodyEl.querySelector('#anirss-torrent-info').innerHTML = '';
            fileInput.value = '';
            renderForm();
          };
          // 自动获取字幕组
          const info = { ani: collectForm(), torrent: state.torrentBase64 };
          api('/api/getCollectionSubgroup', info)
            .then(res => {
              if (res.data && res.data !== '未知字幕组') {
                const sgInput = bodyEl.querySelector('#anirss-coll-subgroup');
                if (sgInput) sgInput.value = res.data;
              }
            })
            .catch(() => {});
          renderForm();
        };
        reader.readAsDataURL(file);
      };

      footEl.innerHTML = `
        <button class="anirss-btn" onclick="this.closest('.anirss-overlay').remove()">取消</button>
        <button id="anirss-coll-preview" class="anirss-btn" ${!state.torrentBase64 ? 'disabled' : ''}>预览</button>
        <button id="anirss-coll-start" class="anirss-btn anirss-primary" ${!state.torrentBase64 ? 'disabled' : ''}>开始</button>`;

      footEl.querySelector('#anirss-coll-preview').onclick = () => {
        showBdPreviewDialog({ ani: collectForm(), torrent: state.torrentBase64 });
      };

      footEl.querySelector('#anirss-coll-start').onclick = () => {
        const info = { ani: collectForm(), torrent: state.torrentBase64 };
        api('/api/startBdCollection', info)
          .then(res => {
            bodyEl.innerHTML = `<div class="anirss-success">${escHtml(res.message || '已开始下载！')}</div>`;
            footEl.innerHTML = `<button class="anirss-btn anirss-primary" onclick="this.closest('.anirss-overlay').remove()">完成</button>`;
          })
          .catch(e => toast(e.message, 'error'));
      };
    }

    function collectForm() {
      const ani = state.ani || {};
      const titleEl = bodyEl.querySelector('#anirss-coll-title');
      const subgroupEl = bodyEl.querySelector('#anirss-coll-subgroup');
      const seasonEl = bodyEl.querySelector('#anirss-coll-season');
      const offsetEl = bodyEl.querySelector('#anirss-coll-offset');
      return {
        ...ani,
        title: titleEl ? titleEl.value.trim() : '',
        subgroup: subgroupEl ? subgroupEl.value.trim() || '未知字幕组' : '未知字幕组',
        season: seasonEl ? parseInt(seasonEl.value) || 1 : 1,
        offset: offsetEl ? parseInt(offsetEl.value) || 0 : 0,
        customDownloadPath: true,
        customEpisode: true,
        match: [],
        exclude: ['^(SPs?|CDs|Scans|PV|menu)/', 'Fonts|NCED|NCOP|迷你动画'],
      };
    }
  }

  // ==================== 注入按钮 ====================

  function injectButton() {
    let attempts = 0;
    const MAX = 30;

    const tryInject = () => {
      attempts++;
      if (document.getElementById('anirss-quick-btn')) return;

      const selectors = [
        '#panelInterestWrapper',
        '#columnSubjectHomeB',
        '#columnSubjectInHomeB',
        '.columnSubjectHomeB',
        '#subjectPanelCollect',
        '#SubjectHomeRight',
        '.subjectSide',
      ];

      let target = null;
      for (const sel of selectors) {
        target = document.querySelector(sel);
        if (target) break;
      }

      if (!target) {
        if (attempts <= MAX) {
          setTimeout(tryInject, 500);
        }
        return;
      }

      const container = document.createElement('div');
      container.className = 'anirss-btn-container';
      container.innerHTML = `
        <button id="anirss-quick-btn" class="anirss-sub-btn">快速订阅</button>
        <button id="anirss-collection-btn" class="anirss-sub-btn anirss-collection-btn">合集下载</button>
        <button id="anirss-settings-btn" class="anirss-settings-btn" title="设置">⚙</button>`;
      target.appendChild(container);

      document.getElementById('anirss-quick-btn').onclick = () => {
        if (!getApiKey()) { showSettings(); return; }
        openQuickSubscribe();
      };
      document.getElementById('anirss-collection-btn').onclick = () => {
        if (!getApiKey()) { showSettings(); return; }
        openCollection();
      };
      document.getElementById('anirss-settings-btn').onclick = () => showSettings();
    };
    tryInject();
  }

  // ==================== 样式 ====================

  GM_addStyle(`
    .anirss-overlay { position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;z-index:999999; }
    .anirss-dialog { background:#fff;border-radius:8px;width:580px;max-height:85vh;display:flex;flex-direction:column;box-shadow:0 4px 24px rgba(0,0,0,0.15); }
    .anirss-match-dialog { width:480px; }
    .anirss-preview-dialog { width:900px; }
    .anirss-dialog-header { display:flex;justify-content:space-between;align-items:center;padding:14px 20px;border-bottom:1px solid #ebeef5;font-size:16px;font-weight:600; }
    .anirss-dialog-close { cursor:pointer;font-size:20px;color:#909399; }
    .anirss-dialog-close:hover { color:#303133; }
    .anirss-body { padding:20px;overflow-y:auto;flex:1;min-height:200px;max-height:62vh; }
    .anirss-foot { padding:12px 20px;border-top:1px solid #ebeef5;display:flex;justify-content:flex-end;gap:8px; }
    .anirss-step-label { font-size:13px;color:#909399;margin-bottom:12px; }
    .anirss-source-badge { display:inline-block;padding:1px 8px;background:#fef0f4;color:#f09199;border-radius:3px;font-size:12px; }

    /* Form */
    .anirss-ani-form { display:flex;flex-direction:column;gap:2px; }
    .anirss-form-item { display:flex;align-items:flex-start;padding:6px 0;border-bottom:1px solid #f5f5f5; }
    .anirss-form-label { width:80px;min-width:80px;font-size:13px;color:#606266;padding-top:8px;text-align:right;padding-right:12px; }
    .anirss-fw { flex:1;min-width:0; }
    .anirss-form-btns { display:flex;justify-content:flex-end;gap:4px;margin-top:6px; }
    .anirss-flex-row { display:flex;align-items:center; }
    .anirss-flex-1 { flex:1; }
    .anirss-gap-4 { gap:4px; }
    .anirss-input-like { padding:8px 12px;border:1px solid #dcdfe6;border-radius:4px;font-size:14px;background:#f5f7fa;min-height:18px; }
    .anirss-link { color:#f09199;text-decoration:none; }
    .anirss-link:hover { text-decoration:underline; }
    .anirss-form-item input, .anirss-form-item select { padding:8px 12px;border:1px solid #dcdfe6;border-radius:4px;font-size:14px;box-sizing:border-box; }
    .anirss-form-item input:focus { outline:none;border-color:#f09199; }
    .anirss-form-item input:disabled { background:#f5f7fa;color:#909399; }
    .anirss-mono { font-family:monospace;font-size:12px !important; }
    .anirss-check-row { display:flex;flex-wrap:wrap;gap:12px;padding:4px 0 4px 92px; }
    .anirss-check { display:flex;align-items:center;gap:4px;font-size:13px;cursor:pointer; }
    .anirss-check input[type="checkbox"] { margin:0; }

    /* Switch */
    .anirss-switch { position:relative;display:inline-block;width:40px;height:20px;margin-top:6px; }
    .anirss-switch input { opacity:0;width:0;height:0; }
    .anirss-switch-slider { position:absolute;cursor:pointer;top:0;left:0;right:0;bottom:0;background:#dcdfe6;border-radius:20px;transition:.2s; }
    .anirss-switch-slider::before { content:"";position:absolute;height:16px;width:16px;left:2px;bottom:2px;background:#fff;border-radius:50%;transition:.2s; }
    .anirss-switch input:checked + .anirss-switch-slider { background:#f09199; }
    .anirss-switch input:checked + .anirss-switch-slider::before { transform:translateX(20px); }

    /* Tags */
    .anirss-e-tag { display:inline-flex;align-items:center;gap:4px;padding:2px 8px;background:#fef0f4;color:#f09199;border-radius:3px;font-size:12px;max-width:300px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
    .anirss-e-close { cursor:pointer;font-style:normal;font-size:14px;line-height:1; }
    .anirss-e-close:hover { color:#f56c6c; }
    .anirss-tag { display:inline-block;padding:2px 8px;margin:2px;background:#fef0f4;color:#f09199;border-radius:3px;font-size:12px; }
    .anirss-tag-all { background:#e1f3d8;color:#67c23a; }
    .anirss-tag-sm { display:inline-block;padding:2px 6px;border-radius:3px;font-size:11px;background:#fef0f4;color:#f09199; }
    .anirss-tag-info { background:#f4f4f5;color:#909399; }
    .anirss-group-order { font-size:11px;color:#f09199;font-weight:600;min-width:18px;text-align:center; }
    .anirss-hint { text-align:center;color:#909399;font-size:13px;margin-bottom:8px; }

    /* Buttons */
    .anirss-btn { padding:8px 16px;border:1px solid #dcdfe6;border-radius:4px;font-size:14px;cursor:pointer;background:#fff;white-space:nowrap; }
    .anirss-btn:hover { background:#f5f7fa; }
    .anirss-btn:disabled { opacity:0.5;cursor:not-allowed; }
    .anirss-primary { background:#f09199;color:#fff;border-color:#f09199; }
    .anirss-primary:hover { background:#e47b8c; }
    .anirss-btn-sm { padding:4px 12px;font-size:12px; }
    .anirss-btn-xs { padding:2px 8px;font-size:11px; }
    .anirss-btn-container { display:flex;align-items:center;gap:6px;margin:12px 0; }
    .anirss-sub-btn {
      padding:7px 14px;border:1px solid #f09199;border-radius:17px;
      font-size:13px;cursor:pointer;white-space:nowrap;
      background:#f09199;color:#fff;
      transition:background 0.2s,border-color 0.2s;
    }
    .anirss-sub-btn:hover { background:#e47b8c;border-color:#e47b8c; }
    .anirss-collection-btn { background:#fff;color:#f09199; }
    .anirss-collection-btn:hover { background:#fef0f4; }
    .anirss-settings-btn {
      padding:7px 9px;border:1px solid #e8e8e8;border-radius:17px;
      font-size:13px;cursor:pointer;background:#fff;color:#666;
      transition:background 0.2s;
    }
    .anirss-settings-btn:hover { background:#f5f5f5; }

    /* Groups */
    .anirss-group-row { margin:2px 0;border-radius:4px;border:1px solid #ebeef5; }
    .anirss-group-row:hover { border-color:#f5c6ce; }
    .anirss-group-row.selected { border-color:#f09199;background:#fef0f4; }
    .anirss-group-titlebar { display:flex;align-items:center;padding:6px 8px;cursor:pointer;user-select:none;gap:6px; }
    .anirss-group-label { font-size:13px;font-weight:500;white-space:nowrap; }
    .anirss-group-updateday { font-size:11px;color:#909399;white-space:nowrap; }
    .anirss-group-tag { font-size:11px;color:#909399;background:#f0f0f0;padding:1px 6px;border-radius:3px;white-space:nowrap; }
    .anirss-group-actions { display:flex;align-items:center;gap:6px;margin-left:auto;flex-shrink:0; }
    .anirss-group-expand { font-size:10px;color:#909399;width:16px;text-align:center;flex-shrink:0; }
    .anirss-group-items { margin:0 8px 6px 24px; }
    .anirss-group-item { padding:6px 8px;margin:3px 0;border-radius:3px;background:#fafafa;border:1px solid #f0f0f0; }
    .anirss-group-item-header { margin-bottom:2px; }
    .anirss-group-item-name { font-size:12px;font-weight:500; }
    .anirss-group-item-meta { display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#909399; }
    .anirss-group-item-actions { display:flex;gap:4px; }

    /* Match dialog */
    .anirss-match-group { margin-top:8px; }
    .anirss-match-option { display:flex;align-items:center;gap:8px;padding:8px 12px;cursor:pointer;border-radius:4px;margin:4px 0; }
    .anirss-match-option:hover { background:#f5f7fa; }
    .anirss-match-option input[type="radio"] { margin:0; }
    .anirss-match-labels { display:flex;flex-wrap:wrap;gap:4px; }

    /* Preview table */
    .anirss-preview-table-wrap { max-height:400px;overflow-y:auto;border:1px solid #ebeef5;border-radius:4px; }
    .anirss-preview-table { width:100%;border-collapse:collapse;font-size:12px; }
    .anirss-preview-table th { position:sticky;top:0;background:#f5f7fa;padding:8px 6px;text-align:left;font-weight:500;border-bottom:1px solid #ebeef5;white-space:nowrap; }
    .anirss-preview-table td { padding:6px;border-bottom:1px solid #f0f0f0; }
    .anirss-preview-table tr:hover td { background:#f5f7fa; }
    .anirss-cell-text { overflow:hidden;text-overflow:ellipsis;display:block;max-width:280px;word-break:break-all;white-space:normal; }

    /* States */
    .anirss-loading,.anirss-error,.anirss-empty,.anirss-success { padding:20px;text-align:center;color:#909399; }
    .anirss-error { color:#f56c6c; }
    .anirss-success { color:#67c23a;font-size:16px;font-weight:600; }
    .anirss-alert-warning { padding:8px 12px;background:#fdf6ec;color:#e6a23c;border-radius:4px;font-size:12px;margin-top:8px; }

    /* Settings */
    .anirss-settings { background:#fff;padding:24px;border-radius:8px;min-width:360px;box-shadow:0 4px 20px rgba(0,0,0,0.15); }
    .anirss-settings h3 { margin:0 0 16px 0;font-size:16px; }
    .anirss-settings label { display:block;margin-bottom:12px;font-size:13px;color:#666; }
    .anirss-settings label input,.anirss-settings label select { display:block;width:100%;margin-top:4px;padding:8px 12px;border:1px solid #ddd;border-radius:4px;font-size:14px;box-sizing:border-box; }
    .anirss-btns { display:flex;justify-content:flex-end;gap:8px;margin-top:16px; }
  `);

  injectButton();
})();
