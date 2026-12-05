/**
 * Gramps Web Custom View: Książka Genealogiczna (Kronika Rodu Jarząbów)
 * Ks. Franciszek Jarząb-Łagowski (141 stron, OCR, zoom, pan, mobile touch)
 */

class GrampsViewBook extends HTMLElement {
  static get observedAttributes() {
    return ['active']
  }

  constructor() {
    super()
    this.currentPage = 1
    this.totalPages = 141
    this.zoomLevel = 1.0
    this.minZoom = 0.6
    this.maxZoom = 4.0
    this.pan = {x: 0, y: 0}
    this.isDragging = false
    this.dragStart = {x: 0, y: 0}
    this.bookIndex = null
    this.showTranscription = false

    // Touch state for mobile
    this.touchState = {
      isPanning: false,
      isPinching: false,
      startX: 0,
      startY: 0,
      initialDistance: 0,
      initialZoom: 1,
      pinchCenter: {x: 0, y: 0},
    }

    this._onKeyDown = this._onKeyDown.bind(this)
    this._onMouseMove = this._onMouseMove.bind(this)
    this._onMouseUp = this._onMouseUp.bind(this)
  }

  connectedCallback() {
    this.render()
    this.loadIndex()
    this.loadPage(this.currentPage)
    window.addEventListener('keydown', this._onKeyDown)
    window.addEventListener('mousemove', this._onMouseMove)
    window.addEventListener('mouseup', this._onMouseUp)
  }

  disconnectedCallback() {
    window.removeEventListener('keydown', this._onKeyDown)
    window.removeEventListener('mousemove', this._onMouseMove)
    window.removeEventListener('mouseup', this._onMouseUp)
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (name === 'active' && this.hasAttribute('active')) {
      if (!this.bookIndex) {
        this.loadIndex()
      }
      this.resetZoom()
      // Scroll to top of book view
      this.scrollIntoView({behavior: 'smooth', block: 'start'})
    }
  }

  async loadIndex() {
    if (this.bookIndex) return
    try {
      const resp = await fetch('/media/book_index.json')
      if (resp.ok) {
        this.bookIndex = await resp.json()
        this.updateTranscription()
      }
    } catch (e) {
      console.warn('Nie udało się wczytać indeksu książki:', e)
    }
  }

  render() {
    this.innerHTML = `
      <style>
        .book-container {
          max-width: 1300px;
          margin: 0 auto;
          padding: 16px 20px 48px;
          display: flex;
          flex-direction: column;
          gap: 16px;
          font-family: inherit;
          box-sizing: border-box;
        }

        .book-hero {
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

        .book-hero-title {
          margin: 0 0 6px 0;
          font-size: 1.35rem;
          font-weight: 700;
          color: var(--md-sys-color-on-surface, #201a18);
        }

        .book-hero-subtitle {
          margin: 0;
          font-size: 0.88rem;
          color: var(--md-sys-color-on-surface-variant, #52443d);
          line-height: 1.45;
        }

        .book-viewer-card {
          background: var(--md-sys-color-surface, #ffffff);
          border: 1px solid var(--md-sys-color-outline-variant, rgba(0,0,0,0.12));
          border-radius: 16px;
          overflow: hidden;
          box-shadow: 0 4px 18px rgba(0, 0, 0, 0.05);
          display: flex;
          flex-direction: column;
        }

        .book-toolbar {
          background: var(--md-sys-color-surface-container-low, #faf6f2);
          border-bottom: 1px solid var(--md-sys-color-outline-variant, rgba(0,0,0,0.1));
          padding: 12px 18px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }

        .book-nav-group, .book-ctrl-group, .book-search-group {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .book-btn {
          background: var(--md-sys-color-surface, #ffffff);
          color: var(--md-sys-color-on-surface, #201a18);
          border: 1px solid var(--md-sys-color-outline, rgba(0,0,0,0.2));
          border-radius: 8px;
          padding: 7px 14px;
          font-size: 0.88rem;
          font-weight: 500;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          user-select: none;
          transition: background 0.15s, border-color 0.15s;
        }

        .book-btn:hover:not(:disabled) {
          background: var(--md-sys-color-surface-container-high, #e8e2dc);
          border-color: var(--md-sys-color-primary, #6d4c41);
        }

        .book-btn:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }

        .book-btn-primary {
          background: var(--md-sys-color-primary, #6d4c41);
          color: var(--md-sys-color-on-primary, #ffffff);
          border-color: transparent;
        }

        .book-btn-primary:hover:not(:disabled) {
          background: var(--md-sys-color-primary-container, #5a3c33);
        }

        .book-page-input {
          width: 58px;
          text-align: center;
          padding: 6px 8px;
          font-size: 0.92rem;
          font-weight: 600;
          border-radius: 8px;
          border: 1px solid var(--md-sys-color-outline, rgba(0,0,0,0.25));
          background: var(--md-sys-color-surface, #ffffff);
          color: var(--md-sys-color-on-surface, #201a18);
          outline: none;
        }

        .book-page-input:focus {
          border-color: var(--md-sys-color-primary, #6d4c41);
          box-shadow: 0 0 0 2px rgba(109, 76, 65, 0.2);
        }

        .book-search-box {
          position: relative;
        }

        .book-search-input {
          width: 240px;
          padding: 7px 12px;
          font-size: 0.88rem;
          border-radius: 8px;
          border: 1px solid var(--md-sys-color-outline, rgba(0,0,0,0.25));
          background: var(--md-sys-color-surface, #ffffff);
          color: var(--md-sys-color-on-surface, #201a18);
          outline: none;
          transition: width 0.2s;
        }

        .book-search-input:focus {
          border-color: var(--md-sys-color-primary, #6d4c41);
          box-shadow: 0 0 0 2px rgba(109, 76, 65, 0.2);
          width: 280px;
        }

        .book-search-dropdown {
          position: absolute;
          top: calc(100% + 6px);
          left: 0;
          width: 380px;
          max-width: 90vw;
          max-height: 420px;
          overflow-y: auto;
          background: var(--md-sys-color-surface-container-high, #fff);
          border: 1px solid var(--md-sys-color-outline-variant, rgba(0,0,0,0.18));
          border-radius: 12px;
          box-shadow: 0 10px 30px rgba(0,0,0,0.18);
          z-index: 1000;
          display: none;
        }

        .book-search-item {
          padding: 10px 14px;
          border-bottom: 1px solid var(--md-sys-color-outline-variant, rgba(0,0,0,0.08));
          cursor: pointer;
          font-size: 0.85rem;
          transition: background 0.15s;
        }

        .book-search-item:hover {
          background: var(--md-sys-color-surface-container-highest, #f0eae4);
        }

        .book-search-item strong {
          color: var(--md-sys-color-primary, #6d4c41);
          display: block;
          margin-bottom: 3px;
        }

        .book-search-item mark {
          background: #ffe082;
          color: #201a18;
          font-weight: 700;
          padding: 1px 3px;
          border-radius: 3px;
        }

        .book-main-viewport {
          position: relative;
          min-height: 600px;
          height: calc(82vh - 120px);
          background: #2b2b2b;
          overflow: hidden;
          cursor: grab;
          display: flex;
          align-items: center;
          justify-content: center;
          user-select: none;
          touch-action: none;
        }

        .book-main-viewport.is-dragging {
          cursor: grabbing;
        }

        .book-img-wrapper {
          transform-origin: center center;
          transition: transform 0.05s ease-out;
          will-change: transform;
        }

        .book-img {
          display: block;
          max-width: 100%;
          max-height: calc(82vh - 140px);
          object-fit: contain;
          box-shadow: 0 12px 36px rgba(0, 0, 0, 0.45);
          border-radius: 4px;
          pointer-events: none;
        }

        .book-transcription-card {
          margin-top: 14px;
          padding: 20px 24px;
          background: var(--md-sys-color-surface-container-low, #faf6f2);
          border: 1px solid var(--md-sys-color-outline-variant, rgba(0,0,0,0.1));
          border-radius: 12px;
          display: none;
        }

        .book-transcription-card.active {
          display: block;
        }

        .book-transcription-title {
          font-size: 1.05rem;
          font-weight: 700;
          margin: 0 0 10px 0;
          color: var(--md-sys-color-on-surface, #201a18);
        }

        .book-transcription-content {
          white-space: pre-wrap;
          font-size: 0.94rem;
          line-height: 1.65;
          color: var(--md-sys-color-on-surface-variant, #3c302a);
          max-height: 400px;
          overflow-y: auto;
          padding: 12px 16px;
          background: var(--md-sys-color-surface, #ffffff);
          border-radius: 8px;
          border: 1px solid var(--md-sys-color-outline-variant, rgba(0,0,0,0.08));
        }

        .book-hints {
          display: flex;
          align-items: center;
          gap: 16px;
          font-size: 0.8rem;
          color: var(--md-sys-color-on-surface-variant, #52443d);
          padding: 8px 18px;
          background: var(--md-sys-color-surface-container, #f5f0eb);
          border-top: 1px solid var(--md-sys-color-outline-variant, rgba(0,0,0,0.08));
          flex-wrap: wrap;
        }

        @media (max-width: 768px) {
          .book-container {
            padding: 10px 10px 32px;
          }
          .book-toolbar {
            flex-direction: column;
            align-items: stretch;
            gap: 10px;
          }
          .book-nav-group, .book-ctrl-group, .book-search-group {
            justify-content: center;
          }
          .book-search-input {
            width: 100%;
          }
          .book-search-input:focus {
            width: 100%;
          }
          .book-main-viewport {
            min-height: 440px;
            height: 60vh;
          }
        }
      </style>

      <div class="book-container">
        <!-- Hero Header -->
        <div class="book-hero">
          <div>
            <h2 class="book-hero-title">📖 Kronika Rodu (Księga Genealogii)</h2>
            <p class="book-hero-subtitle">
              Oryginalna kronika spisana przez <strong>ks. Franciszka Jarząb-Łagowskiego</strong> (Sopot, 11 listopada 1997 r.).
              Zawiera 141 unikalnych stron: odpisy aktów chrztu i małżeństw, poematy rodowe, zdjęcia oraz historię gałęzi rodziny.
            </p>
          </div>
          <button id="btnToggleTranscription" class="book-btn">
            📝 Pokaż transkrypcję
          </button>
        </div>

        <!-- Viewer Card -->
        <div class="book-viewer-card">
          <!-- Toolbar -->
          <div class="book-toolbar">
            <!-- Navigation -->
            <div class="book-nav-group">
              <button id="btnPrev" class="book-btn" title="Poprzednia strona (Strzałka w lewo)">◀ Poprzednia</button>
              <span>Strona</span>
              <input type="number" id="inputPage" class="book-page-input" min="1" max="141" value="1">
              <span>z <strong>141</strong></span>
              <button id="btnNext" class="book-btn" title="Następna strona (Strzałka w prawo)">Następna ▶</button>
            </div>

            <!-- OCR Search -->
            <div class="book-search-group">
              <div class="book-search-box">
                <input type="text" id="inputSearch" class="book-search-input" placeholder="🔍 Szukaj w tekście księgi...">
                <div id="searchDropdown" class="book-search-dropdown"></div>
              </div>
            </div>

            <!-- Zoom & Pan Controls -->
            <div class="book-ctrl-group">
              <button id="btnZoomOut" class="book-btn" title="Oddal (−)">−</button>
              <button id="btnZoomReset" class="book-btn" title="Resetuj zoom (100%)">100%</button>
              <button id="btnZoomIn" class="book-btn" title="Przybliż (+)">+</button>
            </div>
          </div>

          <!-- Main Viewport -->
          <div id="viewport" class="book-main-viewport">
            <div id="imgWrapper" class="book-img-wrapper">
              <img id="bookImg" class="book-img" src="/media/book_pages/page-001.jpg" alt="Strona 1">
            </div>
          </div>

          <!-- Hints -->
          <div class="book-hints">
            <span>💡 <strong>Nawigacja:</strong> Strzałki ← / → (lub przyciski)</span>
            <span>🔍 <strong>Powiększanie:</strong> Kółko myszy / Gest uszczypnięcia na telefonie</span>
            <span>✋ <strong>Przesuwanie:</strong> Przeciągnij myszką lub palcem</span>
          </div>

          <!-- Transcription Panel (expandable) -->
          <div id="transcriptionCard" class="book-transcription-card">
            <h3 id="transcriptionTitle" class="book-transcription-title">Transkrypcja tekstu (Strona 1)</h3>
            <div id="transcriptionContent" class="book-transcription-content">Wczytywanie tekstu...</div>
          </div>
        </div>
      </div>
    `

    this._bindElements()
  }

  _bindElements() {
    this.btnPrev = this.querySelector('#btnPrev')
    this.btnNext = this.querySelector('#btnNext')
    this.inputPage = this.querySelector('#inputPage')
    this.btnZoomIn = this.querySelector('#btnZoomIn')
    this.btnZoomOut = this.querySelector('#btnZoomOut')
    this.btnZoomReset = this.querySelector('#btnZoomReset')
    this.inputSearch = this.querySelector('#inputSearch')
    this.searchDropdown = this.querySelector('#searchDropdown')
    this.viewport = this.querySelector('#viewport')
    this.imgWrapper = this.querySelector('#imgWrapper')
    this.bookImg = this.querySelector('#bookImg')
    this.btnToggleTranscription = this.querySelector('#btnToggleTranscription')
    this.transcriptionCard = this.querySelector('#transcriptionCard')
    this.transcriptionTitle = this.querySelector('#transcriptionTitle')
    this.transcriptionContent = this.querySelector('#transcriptionContent')

    // Page navigation events
    this.btnPrev.addEventListener('click', () =>
      this.loadPage(this.currentPage - 1)
    )
    this.btnNext.addEventListener('click', () =>
      this.loadPage(this.currentPage + 1)
    )
    this.inputPage.addEventListener('change', e =>
      this.loadPage(parseInt(e.target.value, 10) || 1)
    )

    // Zoom events
    this.btnZoomIn.addEventListener('click', () => this.zoomAt(1.25))
    this.btnZoomOut.addEventListener('click', () => this.zoomAt(0.8))
    this.btnZoomReset.addEventListener('click', () => this.resetZoom())

    // Wheel zoom
    this.viewport.addEventListener(
      'wheel',
      e => {
        e.preventDefault()
        const factor = e.deltaY < 0 ? 1.15 : 0.87
        this.zoomAt(factor, e.clientX, e.clientY)
      },
      {passive: false}
    )

    // Mouse drag pan
    this.viewport.addEventListener('mousedown', e => {
      if (e.button !== 0) return
      this.isDragging = true
      this.dragStart = {x: e.clientX - this.pan.x, y: e.clientY - this.pan.y}
      this.viewport.classList.add('is-dragging')
    })

    // Touch events for mobile phones & tablets
    this.viewport.addEventListener('touchstart', e => this._onTouchStart(e), {
      passive: false,
    })
    this.viewport.addEventListener('touchmove', e => this._onTouchMove(e), {
      passive: false,
    })
    this.viewport.addEventListener('touchend', e => this._onTouchEnd(e))

    // Search events
    this.inputSearch.addEventListener('input', e =>
      this._onSearchInput(e.target.value)
    )
    document.addEventListener('click', e => {
      if (!this.contains(e.target)) {
        this.searchDropdown.style.display = 'none'
      }
    })

    // Transcription toggle
    this.btnToggleTranscription.addEventListener('click', () => {
      this.showTranscription = !this.showTranscription
      this.transcriptionCard.classList.toggle('active', this.showTranscription)
      this.btnToggleTranscription.textContent = this.showTranscription
        ? '✕ Ukryj transkrypcję'
        : '📝 Pokaż transkrypcję'
    })
  }

  loadPage(num) {
    num = Math.max(1, Math.min(this.totalPages, num))
    this.currentPage = num

    if (this.inputPage) this.inputPage.value = num
    if (this.btnPrev) this.btnPrev.disabled = num <= 1
    if (this.btnNext) this.btnNext.disabled = num >= this.totalPages

    const pad = String(num).padStart(3, '0')
    if (this.bookImg) {
      this.bookImg.src = `/media/book_pages/page-${pad}.jpg`
      this.bookImg.alt = `Strona ${num}`
    }

    this.resetZoom()
    this.updateTranscription()
  }

  updateTranscription() {
    if (!this.bookIndex) return
    const pageData =
      this.bookIndex[String(this.currentPage)] ||
      this.bookIndex[this.currentPage]
    if (this.transcriptionTitle) {
      this.transcriptionTitle.textContent = `Transkrypcja tekstu (Strona ${this.currentPage})`
    }
    if (this.transcriptionContent) {
      if (pageData && pageData.text && pageData.text.trim()) {
        this.transcriptionContent.textContent = pageData.text
      } else {
        this.transcriptionContent.textContent =
          '(Brak tekstu OCR dla tej strony lub strona ze zdjęciem/rysunkiem)'
      }
    }
  }

  zoomAt(factor, clientX = null, clientY = null) {
    const oldZoom = this.zoomLevel
    const newZoom = Math.min(
      this.maxZoom,
      Math.max(this.minZoom, oldZoom * factor)
    )
    if (newZoom === oldZoom) return

    if (clientX !== null && clientY !== null && this.viewport) {
      const rect = this.viewport.getBoundingClientRect()
      const px = clientX - rect.left - rect.width / 2
      const py = clientY - rect.top - rect.height / 2
      this.pan.x = px - (px - this.pan.x) * (newZoom / oldZoom)
      this.pan.y = py - (py - this.pan.y) * (newZoom / oldZoom)
    } else {
      this.pan.x = this.pan.x * (newZoom / oldZoom)
      this.pan.y = this.pan.y * (newZoom / oldZoom)
    }

    this.zoomLevel = newZoom
    this.updateTransform()
  }

  resetZoom() {
    this.zoomLevel = 1.0
    this.pan = {x: 0, y: 0}
    this.updateTransform()
  }

  updateTransform() {
    if (this.imgWrapper) {
      this.imgWrapper.style.transform = `translate(${this.pan.x}px, ${this.pan.y}px) scale(${this.zoomLevel})`
    }
    if (this.btnZoomReset) {
      this.btnZoomReset.textContent = `${Math.round(this.zoomLevel * 100)}%`
    }
  }

  _onMouseMove(e) {
    if (!this.isDragging) return
    this.pan.x = e.clientX - this.dragStart.x
    this.pan.y = e.clientY - this.dragStart.y
    this.updateTransform()
  }

  _onMouseUp() {
    if (this.isDragging) {
      this.isDragging = false
      this.viewport.classList.remove('is-dragging')
    }
  }

  _onTouchStart(e) {
    if (e.touches.length === 1) {
      this.touchState.isPanning = true
      this.touchState.isPinching = false
      this.touchState.startX = e.touches[0].clientX - this.pan.x
      this.touchState.startY = e.touches[0].clientY - this.pan.y
    } else if (e.touches.length === 2) {
      this.touchState.isPanning = false
      this.touchState.isPinching = true
      const dx = e.touches[0].clientX - e.touches[1].clientX
      const dy = e.touches[0].clientY - e.touches[1].clientY
      this.touchState.initialDistance = Math.hypot(dx, dy)
      this.touchState.initialZoom = this.zoomLevel
      this.touchState.pinchCenter = {
        x: (e.touches[0].clientX + e.touches[1].clientX) / 2,
        y: (e.touches[0].clientY + e.touches[1].clientY) / 2,
      }
    }
  }

  _onTouchMove(e) {
    if (this.touchState.isPanning && e.touches.length === 1) {
      e.preventDefault()
      this.pan.x = e.touches[0].clientX - this.touchState.startX
      this.pan.y = e.touches[0].clientY - this.touchState.startY
      this.updateTransform()
    } else if (this.touchState.isPinching && e.touches.length === 2) {
      e.preventDefault()
      const dx = e.touches[0].clientX - e.touches[1].clientX
      const dy = e.touches[0].clientY - e.touches[1].clientY
      const dist = Math.hypot(dx, dy)
      if (this.touchState.initialDistance > 0) {
        const factor = dist / this.touchState.initialDistance
        const targetZoom = Math.min(
          this.maxZoom,
          Math.max(this.minZoom, this.touchState.initialZoom * factor)
        )
        this.zoomAt(
          targetZoom / this.zoomLevel,
          this.touchState.pinchCenter.x,
          this.touchState.pinchCenter.y
        )
      }
    }
  }

  _onTouchEnd(e) {
    if (e.touches.length === 0) {
      this.touchState.isPanning = false
      this.touchState.isPinching = false
    } else if (e.touches.length === 1) {
      this.touchState.isPanning = true
      this.touchState.isPinching = false
      this.touchState.startX = e.touches[0].clientX - this.pan.x
      this.touchState.startY = e.touches[0].clientY - this.pan.y
    }
  }

  _onKeyDown(e) {
    if (!this.hasAttribute('active')) return
    // Don't intercept if user is typing in an input
    const tag = document.activeElement
      ? document.activeElement.tagName.toLowerCase()
      : ''
    if (tag === 'input' || tag === 'textarea') return

    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      e.preventDefault()
      this.loadPage(this.currentPage - 1)
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      e.preventDefault()
      this.loadPage(this.currentPage + 1)
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault()
      this.zoomAt(1.25)
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault()
      this.zoomAt(0.8)
    } else if (e.key === '0') {
      e.preventDefault()
      this.resetZoom()
    }
  }

  _onSearchInput(query) {
    query = (query || '').trim().toLowerCase()
    if (!query || query.length < 2 || !this.bookIndex) {
      this.searchDropdown.style.display = 'none'
      this.searchDropdown.innerHTML = ''
      return
    }

    const results = []
    for (const [pStr, data] of Object.entries(this.bookIndex)) {
      const pNum = parseInt(pStr, 10)
      const text = data.text || ''
      const textLower = text.toLowerCase()
      const matchIdx = textLower.indexOf(query)
      if (matchIdx !== -1) {
        const start = Math.max(0, matchIdx - 45)
        const end = Math.min(text.length, matchIdx + query.length + 55)
        let snippet = text.substring(start, end).replace(/\n/g, ' ')
        // Highlight keyword
        const regex = new RegExp(
          `(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`,
          'gi'
        )
        snippet = snippet.replace(regex, '<mark>$1</mark>')
        results.push({
          page: pNum,
          snippet:
            (start > 0 ? '…' : '') + snippet + (end < text.length ? '…' : ''),
        })
      }
    }

    if (results.length === 0) {
      this.searchDropdown.innerHTML =
        '<div style="padding: 12px 16px; color: #888;">Brak wyników w tekście książki</div>'
      this.searchDropdown.style.display = 'block'
      return
    }

    results.sort((a, b) => a.page - b.page)

    this.searchDropdown.innerHTML = results
      .map(
        r => `
      <div class="book-search-item" data-page="${r.page}">
        <strong>Strona ${r.page}</strong>
        <div>${r.snippet}</div>
      </div>
    `
      )
      .join('')

    this.searchDropdown.querySelectorAll('.book-search-item').forEach(el => {
      el.addEventListener('click', () => {
        const p = parseInt(el.getAttribute('data-page'), 10)
        this.loadPage(p)
        this.searchDropdown.style.display = 'none'
      })
    })

    this.searchDropdown.style.display = 'block'
  }
}

customElements.define('grampsjs-view-book', GrampsViewBook)
console.log('Gramps Web Custom View: <grampsjs-view-book> zarejestrowany.')
