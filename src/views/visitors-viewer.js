/**
 * Gramps Web Custom View: Logi odwiedzających i statystyki IP (Tylko Administrator)
 */

class GrampsViewVisitors extends HTMLElement {
  static get observedAttributes() {
    return ['active']
  }

  constructor() {
    super()
    this.logs = []
    this.stats = {total: 0, todayVisits: 0, uniqueIps: 0}
    this.searchQuery = ''
    this.searchTimer = null
    this.isLoading = false
  }

  connectedCallback() {
    this.render()
    if (this.hasAttribute('active')) {
      this.fetchLogs()
    }
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (name === 'active' && this.hasAttribute('active')) {
      this.fetchLogs()
    }
  }

  get token() {
    return localStorage.getItem('access_token') || ''
  }

  async fetchLogs(search = '') {
    this.isLoading = true
    const tbody = this.querySelector('#visitorsTableBody')
    if (tbody && !search) {
      tbody.innerHTML = `<tr><td colspan="5" class="table-empty-msg">Ładowanie logów odwiedzin...</td></tr>`
    }

    try {
      const q = search ? `&q=${encodeURIComponent(search)}` : ''
      const res = await fetch(`/api/admin/logs/visits?limit=250${q}`, {
        headers: {
          Authorization: `Bearer ${this.token}`,
          Accept: 'application/json',
        },
      })

      if (res.status === 401 || res.status === 403) {
        this.renderUnauthorized()
        return
      }

      const data = await res.json()
      if (data.success) {
        this.stats = {
          total: data.total || 0,
          todayVisits: data.todayVisits || 0,
          uniqueIps: data.uniqueIps || 0,
        }
        this.logs = data.visits || []
        this.updateStatsUI()
        this.renderTableBody()
      } else {
        if (tbody) {
          tbody.innerHTML = `<tr><td colspan="5" class="table-empty-msg error">${
            data.error || 'Błąd ładowania'
          }</td></tr>`
        }
      }
    } catch (err) {
      console.error('Błąd pobierania wizyt:', err)
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="5" class="table-empty-msg error">Błąd połączenia z serwerem</td></tr>`
      }
    } finally {
      this.isLoading = false
    }
  }

  async clearLogs() {
    if (
      !confirm(
        'Czy na pewno chcesz bezpowrotnie usunąć wszystkie logi odwiedzin?'
      )
    ) {
      return
    }
    try {
      const res = await fetch('/api/admin/logs/visits/clear', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.token}`,
          Accept: 'application/json',
        },
      })
      const data = await res.json()
      if (data.success) {
        alert('Logi odwiedzin zostały wyczyszczone.')
        this.fetchLogs()
      } else {
        alert(data.error || 'Nie udało się wyczyścić logów.')
      }
    } catch (e) {
      alert('Błąd połączenia z serwerem.')
    }
  }

  updateStatsUI() {
    const elTotal = this.querySelector('#statTotal')
    const elToday = this.querySelector('#statToday')
    const elUnique = this.querySelector('#statUnique')
    if (elTotal) elTotal.textContent = this.stats.total
    if (elToday) elToday.textContent = this.stats.todayVisits
    if (elUnique) elUnique.textContent = this.stats.uniqueIps
  }

  renderUnauthorized() {
    const card = this.querySelector('.visitors-card')
    if (card) {
      card.innerHTML = `
        <div style="padding: 48px 24px; text-align: center; color: var(--md-sys-color-error, #ba1a1a);">
          <div style="font-size: 3rem; margin-bottom: 12px;">🔒</div>
          <h2 style="margin: 0 0 8px 0; font-size: 1.3rem;">Brak uprawnień</h2>
          <p style="margin: 0; color: var(--md-sys-color-on-surface-variant, #52443d);">
            Logi odwiedzających są chronione i dostępne wyłącznie dla administratora witryny (matman).
          </p>
        </div>
      `
    }
  }

  escapeHtml(str) {
    if (!str) return ''
    const div = document.createElement('div')
    div.textContent = str
    return div.innerHTML
  }

  renderTableBody() {
    const tbody = this.querySelector('#visitorsTableBody')
    if (!tbody) return

    if (this.logs.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="5" class="table-empty-msg">
            <div style="font-size: 1.8rem; margin-bottom: 6px;">🔍</div>
            <strong>Brak zarejestrowanych wejść</strong>
            <p style="font-size: 0.85rem; margin-top: 4px; color: var(--md-sys-color-on-surface-variant);">
              Wpisy pojawią się automatycznie, gdy użytkownicy wejdą na stronę.
            </p>
          </td>
        </tr>
      `
      return
    }

    tbody.innerHTML = this.logs
      .map(v => {
        const dateStr = v.created_at || 'b.d.'
        const adminTag = v.is_admin
          ? '<span class="pill-badge badge-admin">ADMIN</span>'
          : ''

        let devClass = 'badge-pc'
        if (v.device_type === 'Telefon') devClass = 'badge-mobile'
        else if (v.device_type === 'Tablet') devClass = 'badge-tablet'
        else if (v.device_type === 'Bot / Skrypt') devClass = 'badge-bot'

        const deviceTag = `<span class="pill-badge ${devClass}">${this.escapeHtml(
          v.device_type || 'Komputer'
        )}</span>`
        const browserTag = `<span class="pill-badge badge-browser">${this.escapeHtml(
          v.browser || 'Inna'
        )}</span>`
        const refererInfo = v.referer
          ? `<div class="referer-info">Źródło: ${this.escapeHtml(
              v.referer
            )}</div>`
          : ''

        return `
        <tr>
          <td class="col-time">${this.escapeHtml(dateStr)}</td>
          <td class="col-ip">
            <span class="ip-address">${this.escapeHtml(v.ip)}</span>
            ${adminTag}
          </td>
          <td>${deviceTag}</td>
          <td>${browserTag}</td>
          <td class="col-path">
            <code class="path-code">${this.escapeHtml(v.path || '/')}</code>
            ${refererInfo}
          </td>
        </tr>
      `
      })
      .join('')
  }

  render() {
    this.innerHTML = `
      <style>
        .visitors-view-container {
          max-width: 1300px;
          margin: 0 auto;
          padding: 16px 20px 48px;
          display: flex;
          flex-direction: column;
          gap: 16px;
          box-sizing: border-box;
          font-family: inherit;
        }

        .visitors-hero {
          background: var(--md-sys-color-surface-container, #f5f0eb);
          border: 1px solid var(--md-sys-color-outline-variant, rgba(0,0,0,0.1));
          border-radius: 16px;
          padding: 18px 24px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 20px;
          flex-wrap: wrap;
        }

        .visitors-hero-left {
          display: flex;
          align-items: center;
          gap: 16px;
        }

        .visitors-hero-icon {
          width: 48px;
          height: 48px;
          border-radius: 12px;
          background: var(--md-sys-color-primary, #6D4C41);
          color: #ffffff;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 24px;
          flex-shrink: 0;
        }

        .visitors-hero-title {
          margin: 0 0 4px 0;
          font-size: 1.35rem;
          font-weight: 700;
          color: var(--md-sys-color-on-surface, #201a18);
        }

        .visitors-hero-subtitle {
          margin: 0;
          font-size: 0.88rem;
          color: var(--md-sys-color-on-surface-variant, #52443d);
        }

        .visitors-stats-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
          gap: 14px;
        }

        .stat-card {
          background: var(--md-sys-color-surface, #ffffff);
          border: 1px solid var(--md-sys-color-outline-variant, rgba(0,0,0,0.12));
          border-radius: 14px;
          padding: 16px 20px;
          display: flex;
          align-items: center;
          gap: 16px;
          box-shadow: 0 2px 8px rgba(0,0,0,0.03);
        }

        .stat-icon {
          width: 44px;
          height: 44px;
          border-radius: 10px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 20px;
          background: var(--md-sys-color-surface-container-high, #ece5df);
          color: var(--md-sys-color-primary, #6D4C41);
        }

        .stat-content {
          display: flex;
          flex-direction: column;
        }

        .stat-label {
          font-size: 0.82rem;
          color: var(--md-sys-color-on-surface-variant, #52443d);
          font-weight: 500;
        }

        .stat-val {
          font-size: 1.6rem;
          font-weight: 700;
          color: var(--md-sys-color-on-surface, #201a18);
          line-height: 1.2;
          margin-top: 2px;
        }

        .visitors-card {
          background: var(--md-sys-color-surface, #ffffff);
          border: 1px solid var(--md-sys-color-outline-variant, rgba(0,0,0,0.12));
          border-radius: 16px;
          overflow: hidden;
          box-shadow: 0 4px 18px rgba(0, 0, 0, 0.05);
          display: flex;
          flex-direction: column;
        }

        .visitors-toolbar {
          background: var(--md-sys-color-surface-container-low, #faf6f2);
          border-bottom: 1px solid var(--md-sys-color-outline-variant, rgba(0,0,0,0.1));
          padding: 12px 20px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }

        .search-box {
          position: relative;
          display: flex;
          align-items: center;
          flex: 1;
          max-width: 400px;
          min-width: 200px;
        }

        .search-input {
          width: 100%;
          padding: 8px 14px 8px 34px;
          font-size: 0.88rem;
          border: 1px solid var(--md-sys-color-outline, rgba(0,0,0,0.2));
          border-radius: 8px;
          background: var(--md-sys-color-surface, #ffffff);
          color: var(--md-sys-color-on-surface, #201a18);
          outline: none;
          box-sizing: border-box;
        }

        .search-input:focus {
          border-color: var(--md-sys-color-primary, #6D4C41);
          box-shadow: 0 0 0 2px rgba(109, 76, 65, 0.15);
        }

        .search-icon {
          position: absolute;
          left: 10px;
          color: var(--md-sys-color-on-surface-variant, #52443d);
          font-size: 15px;
          pointer-events: none;
        }

        .btn-group {
          display: flex;
          gap: 8px;
        }

        .btn {
          border-radius: 8px;
          padding: 8px 14px;
          font-size: 0.85rem;
          font-weight: 600;
          cursor: pointer;
          border: 1px solid transparent;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          transition: background 0.15s, transform 0.1s;
        }

        .btn:active {
          transform: translateY(1px);
        }

        .btn-refresh {
          background: var(--md-sys-color-surface, #ffffff);
          color: var(--md-sys-color-on-surface, #201a18);
          border-color: var(--md-sys-color-outline, rgba(0,0,0,0.2));
        }

        .btn-refresh:hover {
          background: var(--md-sys-color-surface-container-high, #ece5df);
        }

        .btn-clear {
          background: #fee2e2;
          color: #991b1b;
          border-color: #fecaca;
        }

        .btn-clear:hover {
          background: #fecaca;
        }

        .table-wrapper {
          overflow-x: auto;
          width: 100%;
        }

        table.visitors-table {
          width: 100%;
          border-collapse: collapse;
          text-align: left;
          font-size: 0.88rem;
        }

        table.visitors-table th {
          background: var(--md-sys-color-surface-container-low, #faf6f2);
          color: var(--md-sys-color-on-surface-variant, #52443d);
          font-weight: 600;
          font-size: 0.78rem;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          padding: 12px 18px;
          border-bottom: 1px solid var(--md-sys-color-outline-variant, rgba(0,0,0,0.1));
          white-space: nowrap;
        }

        table.visitors-table td {
          padding: 12px 18px;
          border-bottom: 1px solid var(--md-sys-color-outline-variant, rgba(0,0,0,0.06));
          vertical-align: middle;
        }

        table.visitors-table tr:hover td {
          background: var(--md-sys-color-surface-container-lowest, #fdfbf9);
        }

        .col-time {
          font-family: monospace;
          font-size: 0.82rem;
          color: var(--md-sys-color-on-surface-variant, #52443d);
          white-space: nowrap;
        }

        .col-ip {
          white-space: nowrap;
        }

        .ip-address {
          font-family: monospace;
          font-weight: 600;
          color: var(--md-sys-color-on-surface, #201a18);
        }

        .col-path {
          max-width: 350px;
        }

        .path-code {
          font-family: monospace;
          font-size: 0.8rem;
          background: var(--md-sys-color-surface-container, #f5f0eb);
          color: var(--md-sys-color-primary, #6D4C41);
          padding: 2px 6px;
          border-radius: 4px;
        }

        .referer-info {
          font-size: 0.75rem;
          color: var(--md-sys-color-on-surface-variant, #52443d);
          margin-top: 3px;
          word-break: break-all;
        }

        .pill-badge {
          display: inline-block;
          font-size: 0.75rem;
          font-weight: 600;
          padding: 2px 8px;
          border-radius: 12px;
          text-transform: capitalize;
        }

        .badge-admin {
          background: #fee2e2;
          color: #b91c1c;
          font-size: 0.68rem;
          font-weight: 800;
          margin-left: 6px;
          vertical-align: middle;
        }

        .badge-pc {
          background: #e0f2fe;
          color: #0369a1;
        }

        .badge-mobile {
          background: #fef3c7;
          color: #b45309;
        }

        .badge-tablet {
          background: #ede9fe;
          color: #6d28d9;
        }

        .badge-bot {
          background: #f3f4f6;
          color: #4b5563;
        }

        .badge-browser {
          background: var(--md-sys-color-surface-container, #f5f0eb);
          color: var(--md-sys-color-on-surface, #201a18);
        }

        .table-empty-msg {
          text-align: center;
          padding: 36px 16px;
          color: var(--md-sys-color-on-surface-variant, #52443d);
        }

        .table-empty-msg.error {
          color: #b91c1c;
        }

        @media (max-width: 768px) {
          .visitors-view-container {
            padding: 12px 12px 36px;
          }
          .visitors-hero {
            padding: 14px 16px;
          }
          .visitors-toolbar {
            flex-direction: column;
            align-items: stretch;
          }
          .search-box {
            max-width: 100%;
          }
          .btn-group {
            justify-content: space-between;
          }
        }
      </style>

      <div class="visitors-view-container">
        <div class="visitors-hero">
          <div class="visitors-hero-left">
            <div class="visitors-hero-icon">🛡️</div>
            <div>
              <h1 class="visitors-hero-title">Logi odwiedzających i ruch na stronie</h1>
              <p class="visitors-hero-subtitle">
                Zapis adresów IP, urządzeń oraz historii wejść na drzewo (dostępny wyłącznie dla Ciebie).
              </p>
            </div>
          </div>
        </div>

        <div class="visitors-stats-grid">
          <div class="stat-card">
            <div class="stat-icon">📈</div>
            <div class="stat-content">
              <span class="stat-label">Wszystkie wejścia</span>
              <span class="stat-val" id="statTotal">${this.stats.total}</span>
            </div>
          </div>
          <div class="stat-card">
            <div class="stat-icon">📅</div>
            <div class="stat-content">
              <span class="stat-label">Dzisiejsze wejścia</span>
              <span class="stat-val" id="statToday" style="color: #15803d;">${this.stats.todayVisits}</span>
            </div>
          </div>
          <div class="stat-card">
            <div class="stat-icon">🌐</div>
            <div class="stat-content">
              <span class="stat-label">Unikalne adresy IP</span>
              <span class="stat-val" id="statUnique" style="color: #0369a1;">${this.stats.uniqueIps}</span>
            </div>
          </div>
        </div>

        <div class="visitors-card">
          <div class="visitors-toolbar">
            <div class="search-box">
              <span class="search-icon">🔍</span>
              <input 
                type="text" 
                class="search-input" 
                placeholder="Filtruj po IP, przeglądarce, ścieżce..."
                id="visitorsSearchInput"
              >
            </div>
            <div class="btn-group">
              <button class="btn btn-refresh" id="btnRefreshLogs">
                <span>🔄 Odśwież</span>
              </button>
              <button class="btn btn-clear" id="btnClearLogs">
                <span>🗑️ Wyczyść logi</span>
              </button>
            </div>
          </div>

          <div class="table-wrapper">
            <table class="visitors-table">
              <thead>
                <tr>
                  <th>Czas wejścia</th>
                  <th>Adres IP</th>
                  <th>Urządzenie</th>
                  <th>Przeglądarka</th>
                  <th>Ścieżka / Źródło</th>
                </tr>
              </thead>
              <tbody id="visitorsTableBody">
                <tr>
                  <td colspan="5" class="table-empty-msg">Ładowanie logów odwiedzin...</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `

    // Bind event handlers
    const searchInput = this.querySelector('#visitorsSearchInput')
    if (searchInput) {
      searchInput.addEventListener('input', e => {
        clearTimeout(this.searchTimer)
        this.searchTimer = setTimeout(() => {
          this.fetchLogs(e.target.value.trim())
        }, 250)
      })
    }

    const btnRefresh = this.querySelector('#btnRefreshLogs')
    if (btnRefresh) {
      btnRefresh.addEventListener('click', () => {
        const query = searchInput ? searchInput.value.trim() : ''
        this.fetchLogs(query)
      })
    }

    const btnClear = this.querySelector('#btnClearLogs')
    if (btnClear) {
      btnClear.addEventListener('click', () => {
        this.clearLogs()
      })
    }
  }
}

customElements.define('grampsjs-view-visitors', GrampsViewVisitors)
