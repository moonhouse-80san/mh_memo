/* MH 관리자 메모판 (mh_memo) 애드온 — 관리자 전용 메모판 v1.2.0 (범용 게시판 스킨용)
   · mh_viewer 스킨의 최신 js/memo.js 메모판 기능(v1.3.18)을 모든 게시판 스킨에서 동작하도록 옮긴 것.
   · v1.2.0: 본문 복사는 메모판에 자동 담지 않고 안내만 · [같이 채우기] 체크 · 지우기/반영/되돌리기/백업 복원 뒤 메모판 닫기 ·
     되돌리기 때 삭제 메모 되살리지 않기 · 모바일 키보드 높이 대응(visualViewport)·수정 마침 닫기 · 터치 선택 버튼 위치 보정 · 게시판별 열림 상태.
   · 글마다 서버(files/vrs_memo/<해시>.json, addons/mh_memo/api.php)에 저장한다 — mh_viewer 메모판과 같은 파일·형식.
   · 스킨 HTML 을 고치지 않고 플로팅 [메모] 버튼(#mhm-memo-tg)과 패널(#mhm-memo)을 #mhm-root 안에 직접 주입한다.
   · 본문 컨테이너는 .rhymix_content · .xe_content · .rd_body article.urllink · article 등에서 자동으로 찾는다.
   · 본문에서 문장을 고르면 [메모판에 담기] 버튼이 뜨고, 복사(Ctrl+C·우클릭 복사·모바일 복사)하면
     글 제목 + 몇째 줄과 함께 자동으로 메모판에 담아 서버에 저장한다.
   · [게시글에 반영](check → apply, 1곳/여러 곳·한 곳만·전체·지우기) · [↩ 직전 수정 되돌리기] · [백업] ·
     게시판 공통 [노트](삭제하면 1번부터 재번호) 모두 mh_viewer 메모판과 같다.
   · 클래스·ID·저장 키(mhm:*)는 모두 mhm-* 접두사라 mh_viewer 의 vrs-* 와 겹치지 않는다.
   · 설정은 init 시점에 window.mhMemoConfig 를 다시 읽어 라이믹스 자원 통합(combined JS) 순서 문제를 막는다.
   · 항목 글자는 반드시 textContent / textarea.value 로만 다룬다. */

(function (window, document) {
	'use strict';

	/* 설정은 init 시점에 window.mhMemoConfig 를 다시 읽는다.
	   라이믹스 자원 통합(combined JS)으로 인라인 설정 스크립트가 이 파일보다 늦게 실행되어도
	   DOMContentLoaded/init 때 다시 읽으면 그때는 이미 설정이 들어와 있다. */
	var cfg = {};
	var booted = false;

	function el(id) { return document.getElementById(id); }

	function readCfg() {
		var c = window.mhMemoConfig;
		if (!c || typeof c !== 'object' || !c.api || !c.srl) return null;
		return c;
	}

	/* 우리가 화면에 주입한 UI(#mhm-root) 안의 노드인가 — 본문 선택·복사 범위에서 제외한다 */
	function isOurs(node) {
		if (!node) return false;
		var root = el('mhm-root');
		if (!root) return false;
		if (root === node) return true;
		return !!(root.contains && root.contains(node));
	}
	function pad2(n) { return (n < 10 ? '0' : '') + n; }

	function request(url, opts) {
		opts = opts || {};
		opts.credentials = 'same-origin';
		var headers = opts.headers || {};
		var meta = document.querySelector("meta[name='csrf-token']");
		var token = (meta && meta.getAttribute('content')) || cfg.csrfToken || '';
		if (token) headers['X-CSRF-Token'] = token;
		opts.headers = headers;
		if (opts.json) {
			headers['Content-Type'] = 'application/json';
			opts.body = JSON.stringify(opts.json);
		}
		if (window.fetch) return window.fetch(url, opts);
		return new Promise(function (resolve, reject) {
			var xhr = new XMLHttpRequest();
			xhr.open(opts.method || 'GET', url, true);
			xhr.withCredentials = true;
			Object.keys(headers).forEach(function (h) { xhr.setRequestHeader(h, headers[h]); });
			xhr.onload = function () {
				resolve({
					ok: xhr.status >= 200 && xhr.status < 300,
					status: xhr.status,
					json: function () { return Promise.resolve(JSON.parse(xhr.responseText)); }
				});
			};
			xhr.onerror = function () { reject(new Error('network')); };
			xhr.send(opts.body || null);
		});
	}

	/* ------------------------------------------------------------ UI 주입
	   스킨 HTML 을 고치지 않아도 어느 게시판에서나 열리도록,
	   아이콘 스프라이트 · 플로팅 [메모] 버튼 · 패널 · 드래그 담기 버튼을 #mhm-root 안에 직접 만든다.
	   클래스·ID 는 모두 mhm-* 로 mh_viewer 스킨의 vrs-* 와 겹치지 않는다. */
	function injectUi() {
		if (el('mhm-root')) return true;
		if (!document.body) return false;
		var pos = (cfg.btnPosition === 'tr' || cfg.btnPosition === 'bl') ? cfg.btnPosition : 'br';
		var root = document.createElement('div');
		root.id = 'mhm-root';
		root.className = 'mhm-root';
		root.innerHTML = [
			'<svg xmlns="http://www.w3.org/2000/svg" class="mhm-sprite" aria-hidden="true" focusable="false" width="0" height="0">',
			'<symbol id="mhm-i-memo" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4.5h14A1.5 1.5 0 0 1 20.5 6v8.5L15.5 19.5H5A1.5 1.5 0 0 1 3.5 18V6A1.5 1.5 0 0 1 5 4.5z"/><path d="M15.5 19.5V16a1.5 1.5 0 0 1 1.5-1.5h3.5"/><path d="M7.5 9h9M7.5 12.5h6"/></g></symbol>',
			'<symbol id="mhm-i-close" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></g></symbol>',
			'<symbol id="mhm-i-plus" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 6v12M6 12h12"/></g></symbol>',
			'<symbol id="mhm-i-pencil" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l4.2-1 10-10a2.1 2.1 0 0 0-3-3l-10 10z"/><path d="M14.5 5.5l3 3"/></g></symbol>',
			'<symbol id="mhm-i-trash" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 7h15M9.5 7V5.2a1.2 1.2 0 0 1 1.2-1.2h2.6a1.2 1.2 0 0 1 1.2 1.2V7"/><path d="M6.5 7l.8 11.2a1.5 1.5 0 0 0 1.5 1.3h6.4a1.5 1.5 0 0 0 1.5-1.3L17.5 7"/><path d="M10.2 10.5v5.5M13.8 10.5v5.5"/></g></symbol>',
			'<symbol id="mhm-i-copy" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M5.5 15.5V5.5a1 1 0 0 1 1-1h10"/></g></symbol>',
			'<symbol id="mhm-i-check" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.6l4.4 4.4L19 6.6"/></g></symbol>',
			'</svg>',
			'<button type="button" class="mhm-fab mhm-pos-' + pos + '" id="mhm-memo-tg" aria-haspopup="dialog" aria-expanded="false" aria-controls="mhm-memo" title="메모판 — 이 글의 메모를 적어 둡니다" aria-label="메모판">',
			'<svg width="16" height="16" aria-hidden="true"><use href="#mhm-i-memo"></use></svg><span class="mhm-fab-tx">메모</span>',
			'</button>',
			'<aside class="mhm-memo" id="mhm-memo" role="dialog" aria-label="메모판" hidden>',
			'<div class="mhm-memo-hd">',
			'<span class="mhm-memo-ic" aria-hidden="true"><svg width="16" height="16"><use href="#mhm-i-memo"></use></svg></span>',
			'<strong class="mhm-memo-t">메모판</strong>',
			'<span class="mhm-memo-cnt" id="mhm-memo-cnt" aria-live="polite"></span>',
			'<button type="button" class="mhm-btn mhm-btn-sm mhm-btn-i mhm-memo-x" id="mhm-memo-x" aria-label="메모판 닫기" title="닫기">',
			'<svg width="16" height="16" aria-hidden="true"><use href="#mhm-i-close"></use></svg>',
			'</button>',
			'</div>',
			'<div class="mhm-memo-tools">',
			'<button type="button" class="mhm-btn mhm-btn-sm mhm-memo-add" id="mhm-memo-add" title="빈 메모 추가">',
			'<svg width="16" height="16" aria-hidden="true"><use href="#mhm-i-plus"></use></svg><span class="mhm-memo-add-tx">새 메모</span>',
			'</button>',
			'<button type="button" class="mhm-btn mhm-btn-sm mhm-memo-noteb" id="mhm-memo-noteb" aria-expanded="false" aria-controls="mhm-memo-notes" title="게시판 공통 노트 — 이 게시판의 모든 글에서 함께 보는 노트를 적어 둡니다">',
			'<svg width="16" height="16" aria-hidden="true"><use href="#mhm-i-pencil"></use></svg><span class="mhm-memo-add-tx">노트</span>',
			'</button>',
			'<button type="button" class="mhm-btn mhm-btn-sm mhm-memo-bkb" id="mhm-memo-bkb" aria-expanded="false" aria-controls="mhm-memo-bk" title="게시글에 반영할 때 만든 원본 백업 파일을 보고 지웁니다">',
			'<svg width="16" height="16" aria-hidden="true"><use href="#mhm-i-trash"></use></svg><span class="mhm-memo-add-tx">백업</span>',
			'</button>',
			'<span class="mhm-memo-st" id="mhm-memo-st" role="status" aria-live="polite"></span>',
			'</div>',
			'<div class="mhm-memo-bk" id="mhm-memo-bk" hidden>',
			'<div class="mhm-memo-bk-hd"><strong>백업 파일</strong><span class="mhm-memo-bk-sum" id="mhm-memo-bk-sum"></span></div>',
			'<div class="mhm-memo-bk-list" id="mhm-memo-bk-list"></div>',
			'<div class="mhm-memo-bk-btns">',
			'<button type="button" class="mhm-btn mhm-btn-sm" id="mhm-memo-bk-prune">최근 5개만 남기기</button>',
			'<button type="button" class="mhm-btn mhm-btn-sm" id="mhm-memo-bk-clear">이 글 백업 모두 삭제</button>',
			'<button type="button" class="mhm-btn mhm-btn-sm" id="mhm-memo-bk-purge" hidden>전체 글의 30일 지난 백업 삭제</button>',
			'</div>',
			'<p class="mhm-memo-bk-note">백업은 [게시글에 반영]할 때마다 원본 본문을 한 개씩 저장합니다. [복원]을 누르면 그 시점 본문으로 되돌리고, [삭제]하면 되돌릴 수 없습니다.</p>',
			'</div>',
			'<div class="mhm-memo-notes" id="mhm-memo-notes" hidden>',
			'<div class="mhm-memo-notes-hd">',
			'<strong class="mhm-memo-notes-t">게시판 공통 노트</strong>',
			'<span class="mhm-memo-notes-cnt" id="mhm-memo-notes-cnt" aria-live="polite"></span>',
			'<button type="button" class="mhm-btn mhm-btn-sm mhm-memo-notes-add" id="mhm-memo-notes-add" title="빈 노트 추가 (번호 자동 부여)">',
			'<svg width="16" height="16" aria-hidden="true"><use href="#mhm-i-plus"></use></svg><span>새 노트</span>',
			'</button>',
			'</div>',
			'<p class="mhm-memo-notes-guide">이 게시판의 모든 글에서 함께 봅니다. [게시글에 반영]이나 자동 삭제에는 섞이지 않습니다.</p>',
			'<div class="mhm-memo-notes-list" id="mhm-memo-notes-list"></div>',
			'<p class="mhm-memo-notes-empty" id="mhm-memo-notes-empty">아직 노트가 없습니다. [+ 새 노트]를 눌러 앞으로의 전개나 떠오른 문구를 적어 두세요.</p>',
			'<div class="mhm-memo-notes-ft">',
			'<span class="mhm-memo-notes-st" id="mhm-memo-notes-st" role="status" aria-live="polite"></span>',
			'</div>',
			'</div>',
			'<div class="mhm-memo-list" id="mhm-memo-list"></div>',
			'<p class="mhm-memo-empty" id="mhm-memo-empty">아직 메모가 없습니다. 본문에서 문장을 끌어 선택하면 「메모판에 담기」 버튼이 나타납니다.</p>',
			'</aside>',
			'<div class="mhm-memo-sel" id="mhm-memo-sel" hidden>',
			'<button type="button" class="mhm-memo-selb" id="mhm-memo-selb"><svg width="16" height="16" aria-hidden="true"><use href="#mhm-i-memo"></use></svg><span>메모판에 담기</span></button>',
			'</div>'
		].join('');
		document.body.appendChild(root);
		return true;
	}

	function boot() {
		if (booted) return;
		var conf = readCfg();
		if (!conf) return;              /* 인라인 설정(window.mhMemoConfig)이 아직 없으면 기다린다 */
		cfg = conf;
		if (!document.body) return;
		if (!injectUi()) return;
		booted = true;

		var btn = el('mhm-memo-tg');
		var panel = el('mhm-memo');
		if (!btn || !panel) { booted = false; return; }

		var listEl = el('mhm-memo-list');
		var emptyEl = el('mhm-memo-empty');
		var cntEl = el('mhm-memo-cnt');
		var stEl = el('mhm-memo-st');
		var addBtn = el('mhm-memo-add');
		var xBtn = el('mhm-memo-x');
		var selWrap = el('mhm-memo-sel');
		var selBtn = el('mhm-memo-selb');
		/* 본문 상자 자동 탐색 — 스킨마다 다른 본문 컨테이너를 우선순위대로 찾는다.
		   (rhymix_content·xe_content 를 가진 기본 스킨, .rd_body article.urllink 를 쓰는 스케치북,
		    .vrs-article-body 를 쓰는 mh_viewer 등) 같은 선택자에 여러 개가 걸리면 글이 가장 긴 것을 고른다.
		   (중요: findContentRoot() 를 부르기 전에 이 배열이 먼저 정의되어 있어야 한다 — var 는 호이스팅되어
		    여기서 먼저 부르면 undefined.length 로 boot 가 중단된다) */
		var CONTENT_SELECTORS = [
			'#vrs-body',
			'.vrs-article-body',
			'.rd_body article.urllink',
			'article.urllink',
			'.rd_body .rd_content',
			'.rhymix_content',
			'.xe_content',
			'.document_content',
			'.board_read .content',
			'article .xe_content',
			'article'
		];
		var body = findContentRoot();
		var hd = null;                  /* 뷰어 상단 바 대신 기본 여백(--mhm-memo-top: 12px)을 쓴다 */
		var app = el('mhm-root') || document.body;

		/* 우측 하단 [메모] 버튼이 사이트의 [▲ 상단으로] 같은 고정 버튼(.btn_top, .gototop 등)과 겹치지 않게,
		   그 버튼이 화면 오른쪽 아래에 보이면 그 위로 올려 둔다. (기본 위치 br 일 때만) */
		var fabPos = (cfg.btnPosition === 'tr' || cfg.btnPosition === 'bl') ? cfg.btnPosition : 'br';
		var TOP_BTN_SEL = '.btn_top, .gototop, .js-top, .go_top, .go-top, .scroll_top, .scroll-top, .scrollToTop, .scroll-to-top, .back-to-top, .back_to_top, .to_top, .to-top, .top_btn, .btn-top, #go_top, #btn_top, #gototop, #top_btn, #top-btn, [class*="gototop"], [class*="go-top"], [class*="go_top"], [class*="btn_top"], [class*="btn-top"], [class*="scroll_top"], [class*="scroll-top"]';
		function syncFabOverlap() {
			if (fabPos !== 'br') return;
			var cands = document.querySelectorAll(TOP_BTN_SEL);
			var lift = 0;
			for (var i = 0; i < cands.length; i++) {
				var c = cands[i];
				if (app.contains(c)) continue;
				var cs = window.getComputedStyle ? window.getComputedStyle(c) : null;
				if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || cs.position !== 'fixed') continue;
				if (parseFloat(cs.opacity) === 0 || cs.pointerEvents === 'none') continue;
				var cr = c.getBoundingClientRect();
				if (cr.width <= 0 || cr.height <= 0) continue;
				/* 화면 오른쪽 아래(오른쪽 40% 이내, 아래쪽 절반 이내)에 떠 있는 버튼만 */
				if (cr.left < window.innerWidth * 0.6 || cr.top < window.innerHeight * 0.5) continue;
				var need = Math.round(window.innerHeight - cr.top + 10);
				if (need > lift) lift = need;
			}
			if (lift > 0) app.style.setProperty('--mhm-fab-br-bottom', lift + 'px');
			else app.style.removeProperty('--mhm-fab-br-bottom');
		}
		syncFabOverlap();
		var fabRaf = 0;
		function queueFabSync() {
			if (fabRaf) return;
			fabRaf = window.requestAnimationFrame(function () { fabRaf = 0; syncFabOverlap(); });
		}
		window.addEventListener('scroll', queueFabSync, { passive: true });
		window.addEventListener('resize', queueFabSync);
		if (window.MutationObserver) {
			var topBtnList = document.querySelectorAll(TOP_BTN_SEL);
			if (topBtnList.length) {
				var topMo = new MutationObserver(queueFabSync);
				for (var ti = 0; ti < topBtnList.length; ti++) {
					if (app.contains(topBtnList[ti])) continue;
					topMo.observe(topBtnList[ti], { attributes: true, attributeFilter: ['style', 'class'] });
					topBtnList[ti].addEventListener('transitionend', queueFabSync);
				}
			}
		}

		/* v1.1.2: 게시판 공통 노트 */
		var notesBtn = el('mhm-memo-noteb');
		var notesPanel = el('mhm-memo-notes');
		var notesListEl = el('mhm-memo-notes-list');
		var notesEmptyEl = el('mhm-memo-notes-empty');
		var notesCntEl = el('mhm-memo-notes-cnt');
		var notesAddBtn = el('mhm-memo-notes-add');
		var notesStEl = el('mhm-memo-notes-st');
		var bkBtnEl = el('mhm-memo-bkb');
		var bkBoxEl = el('mhm-memo-bk');

		/* v1.2.10: 메모판 열림 상태는 게시판별 키(mhm:memo_open:<mid, 없으면 srl<module_srl>>).
		   자동 삭제(v1.3.7: 같이 채우기)는 편집 동작 설정이라 공통.
		   v1.3.16: 예전 되돌리기용 메모 기억(mhm:memo_undo:<srl>)은 쓰지 않고 시작할 때 지운다 */
		function boardBid() {
			var m = String(cfg.mid || '').replace(/[^A-Za-z0-9_-]/g, '');
			if (m) return m;
			var sv = String(cfg.moduleSrl || '').replace(/[^0-9]/g, '');
			return (sv && sv !== '0') ? ('srl' + sv) : 'default';
		}
		var KEY_OPEN = 'mhm:memo_open:' + boardBid();
		var KEY_AUTODEL = 'mhm:memo_autodel';
		var KEY_ADDSAME = 'mhm:memo_add_same';   /* v1.3.7: [메모판에 담기] 때 원문·수정글 함께 채우기(전역, 기본 켜짐) */
		var KEY_UNDO = 'mhm:memo_undo:';
		var MAX_ITEMS = 100;
		var MAX_CHARS = 10000;
		var MAX_LOC = 300;
		var MAX_NOTES = 100;
		var MAX_NOTE_TITLE = 200;
		var MAX_NOTE_BODY = 20000;
		var MAX_NOTE_NO = 999999;
		var DEBOUNCE = 900;
		var SVGNS = 'http://www.w3.org/2000/svg';

		var items = [];      /* [{ id, loc, t, edit, at, fresh? }] — 최신이 앞(맨 위) */
		/* v1.1.2: 게시판 공통 노트 — [{ id, no, title, body, at, updated, fresh? }] 번호 내림차순(큰 번호가 위) */
		var notes = [];
		var notesNextNo = 1;
		var notesOpen = false, notesLoaded = false, notesLoadPromise = null;
		var notesSaveTimer = 0, notesSaving = false, notesDirty = false, notesSaveAgain = false;
		var notesWaiters = [];
		var applyFooter = null;
		var open = false, loaded = false, loadPromise = null;
		var saveTimer = 0, saving = false, dirty = false, saveAgain = false;
		var saveWaiters = [];   /* 저장이 끝나기를 기다리는 콜백 (게시글에 반영 전에 최신 메모를 먼저 저장) */
		var selText = '', selLoc = '', selLine = '';
		var selTimer = 0, scrollRaf = 0;
		var selEventsOn = false;
		var suppressCopy = false;   /* [메모판에 담기] 가 스스로 낸 copy 이벤트(클립보드 복사)를 onCopy 가 무시하게 */
		/* v1.3.1: 모바일 시트(≤1099px)에서 메모 수정글 편집을 마치면(포커스가 빠지고 저장 완료) 메모판을 닫는다 */
		var lastDown = { t: 0, inPanel: false, toggle: false };   /* 마지막 누름이 메모판 안/토글 버튼이었는지 */
		var swallowClickUntil = 0;   /* 바깥을 눌러 닫은 그 한 번의 탭이 본문을 누르지 않게 */

		/* v1.1.1: 반영한 메모 자동 삭제(기본 켜짐) · 직전 수정 되돌리기 */
		var autoDel = (cfg.autoDelete !== false);
		var canUndo = false, undoAt = 0, undoBusy = false;
		var undoBtn = null;
		try {
			var adSaved = window.localStorage.getItem(KEY_AUTODEL);
			if (adSaved === '0') autoDel = false;
			else if (adSaved === '1') autoDel = true;
		} catch (e) {}
		/* v1.3.7: 담기 때 원문과 수정글에 같은 글을 함께 채울지 — 사용자 전역 설정, 기본 켜짐('1') */
		var addSame = true;
		try { if (window.localStorage.getItem(KEY_ADDSAME) === '0') addSame = false; } catch (e) {}
		/* v1.3.16: 예전 버전이 남긴 되돌리기용 메모 기억(mhm:memo_undo:*)은 더 쓰지 않으므로 지운다 */
		try {
			var lsKeys = [];
			for (var kk = 0; kk < window.localStorage.length; kk++) {
				var kname = window.localStorage.key(kk);
				if (kname && kname.indexOf(KEY_UNDO) === 0) lsKeys.push(kname);
			}
			lsKeys.forEach(function (kname) { try { window.localStorage.removeItem(kname); } catch (e) {} });
		} catch (e) {}

		/* ------------------------------------------------------------ 상태 표시 */
		function setStatus(text, cls) {
			if (!stEl) return;
			stEl.textContent = text || '';
			stEl.className = 'mhm-memo-st' + (cls ? ' ' + cls : '');
		}
		function setCount() {
			if (cntEl) cntEl.textContent = items.length + '개';
			if (emptyEl) emptyEl.hidden = notesOpen || items.length > 0;
		}
		function genId() {
			return 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
		}
		function fmtTime(at) {
			if (!at) return '';
			var d = new Date(at * 1000);
			if (isNaN(d.getTime())) return '';
			return (d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
		}
		function icon(id, size) {
			var svg = document.createElementNS(SVGNS, 'svg');
			svg.setAttribute('width', size || 14);
			svg.setAttribute('height', size || 14);
			svg.setAttribute('aria-hidden', 'true');
			var use = document.createElementNS(SVGNS, 'use');
			use.setAttribute('href', '#' + id);
			svg.appendChild(use);
			return svg;
		}
		function pinIcon() {
			var svg = document.createElementNS(SVGNS, 'svg');
			svg.setAttribute('width', '12');
			svg.setAttribute('height', '12');
			svg.setAttribute('viewBox', '0 0 16 16');
			svg.setAttribute('aria-hidden', 'true');
			var path = document.createElementNS(SVGNS, 'path');
			path.setAttribute('d', 'M8 1.5c-2.5 0-4.5 2-4.5 4.5 0 3.2 4.5 8.5 4.5 8.5s4.5-5.3 4.5-8.5c0-2.5-2-4.5-4.5-4.5zm0 6.2a1.7 1.7 0 1 1 0-3.4 1.7 1.7 0 0 1 0 3.4z');
			path.setAttribute('fill', 'currentColor');
			svg.appendChild(path);
			return svg;
		}

		/* ------------------------------------------------------------ 안내 토스트 */
		var toastEl = null, toastTimer = 0;
		function toast(text) {
			if (!toastEl) {
				toastEl = document.createElement('div');
				toastEl.className = 'mhm-memo-toast';
				toastEl.setAttribute('role', 'status');
				toastEl.setAttribute('aria-live', 'polite');
				app.appendChild(toastEl);
			}
			toastEl.textContent = text;
			toastEl.classList.remove('on');
			void toastEl.offsetWidth;
			toastEl.classList.add('on');
			window.clearTimeout(toastTimer);
			toastTimer = window.setTimeout(function () { toastEl.classList.remove('on'); toastTimer = 0; }, 2200);
		}

		/* ------------------------------------------------------------ 위치(회차명·몇째 줄) 계산 */
		var BLOCK_TAGS = /^(P|DIV|LI|UL|OL|DL|DT|DD|H[1-6]|BLOCKQUOTE|PRE|SECTION|ARTICLE|HEADER|FOOTER|ASIDE|TABLE|TBODY|THEAD|TFOOT|TR|TD|TH|FIGURE|FIGCAPTION|HR|ADDRESS)$/;

		function pageTitle() {
			/* 회차명·글 제목 — 뷰어 스킨(.vrs-article-t) → 스케치북(.rd_title 등) → 기본 스킨(.document_title 등) → h1 → 문서 title */
			var sel = '.vrs-article-t, .vrs-title, .document_title, .rd_title, .rd_hd h1, .read_header h1, .title_holder .title, .board_read h1, article h1, main h1, #content h1, .content_area h1, h2.title, h1';
			var nodes = [];
			try { nodes = document.querySelectorAll(sel); } catch (e) {}
			for (var i = 0; i < nodes.length; i++) {
				if (isOurs(nodes[i])) continue;
				var s = (nodes[i].textContent || '').replace(/[\s\u00a0]+/g, ' ').trim();
				if (s && s.length <= 200) return s;
			}
			var t = (document.title || '').replace(/[\s\u00a0]+/g, ' ').trim();
			return t.slice(0, 200);
		}

		/* #vrs-body 안의 글을 문서 순서대로 한 줄짜리 문자열로 펴고,
		   <br>·개행·문단(<p>/<div>/<li> …) 경계를 \n 으로 본다.
		   각 텍스트 노드가 펴진 문자열의 어디에서 시작하는지(entries)와
		   글자 위치마다 몇째 줄인지(posLine, 빈 줄 제외 1부터)를 함께 돌려준다. */
		function buildLineMap(root) {
			var flat = '';
			var entries = [];
			function brk() {
				if (flat.length && flat.charAt(flat.length - 1) !== '\n') flat += '\n';
			}
			function walk(node) {
				for (var n = node.firstChild; n; n = n.nextSibling) {
					if (n.nodeType === 3) {
						entries.push({ node: n, base: flat.length });
						flat += n.nodeValue;
					} else if (n.nodeType === 1) {
						var tag = n.tagName ? n.tagName.toUpperCase() : '';
						if (tag === 'BR') { flat += '\n'; continue; }
						if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE') continue;
						/* 본문 안에 끼어든 부가 UI(게시글 복사 도구 모음 등)는 줄 수에서 뺀다 */
						if (n.classList && (n.classList.contains('view_copy') || n.classList.contains('mhm-memo-skip'))) continue;
						var isBlock = BLOCK_TAGS.test(tag);
						if (isBlock) brk();
						walk(n);
						if (isBlock) brk();
					}
				}
			}
			walk(root);

			var n = flat.length;
			var posLine = new Int32Array(n + 1);
			var lineNo = 0, i = 0;
			var lineStarts = [];
			while (i < n) {
				var j = flat.indexOf('\n', i);
				if (j < 0) j = n;
				var seg = flat.slice(i, j);
				if (seg.replace(/\u00a0/g, ' ').trim() !== '') {
					lineNo++;
					for (var k = i; k < j; k++) posLine[k] = lineNo;
					posLine[j] = lineNo;
					/* 줄 번호 표시용: 이 줄의 첫 글자(공백 제외) 위치 */
					var q = i;
					while (q < j && /[\s\u00a0]/.test(flat.charAt(q))) q++;
					lineStarts.push({ line: lineNo, index: (q < j ? q : i) });
				}
				i = j + 1;
			}
			/* 빈 줄·앞뒤 공백 위치는 가까운 줄 번호로 채운다 */
			var last = 0, p;
			for (p = 0; p <= n; p++) { if (posLine[p]) last = posLine[p]; else if (last) posLine[p] = last; }
			var next = 0;
			for (p = n; p >= 0; p--) { if (posLine[p]) next = posLine[p]; else if (next) posLine[p] = next; }
			return { flat: flat, entries: entries, posLine: posLine, total: lineNo, starts: lineStarts };
		}

		/* 선택 경계(컨테이너+오프셋)가 펴진 문자열의 몇 번째 글자 위치인지 */
		function boundaryPos(container, offset, map) {
			if (!container) return -1;
			var i;
			if (container.nodeType === 3) {
				for (i = 0; i < map.entries.length; i++) {
					if (map.entries[i].node === container) {
						var len = container.nodeValue ? container.nodeValue.length : 0;
						return map.entries[i].base + Math.max(0, Math.min(offset || 0, len));
					}
				}
				return -1;
			}
			/* 요소 경계(드물다): 그 지점 뒤의 첫 글자 위치를 찾는다 */
			try {
				var r = document.createRange();
				r.setStart(container, offset || 0);
				r.collapse(true);
				var SST = window.Range ? window.Range.START_TO_START : 0;
				for (i = 0; i < map.entries.length; i++) {
					var rr = document.createRange();
					rr.selectNodeContents(map.entries[i].node);
					if (rr.compareBoundaryPoints(SST, r) >= 0) return map.entries[i].base;
				}
			} catch (e) {}
			return map.flat.length;
		}

		/* CONTENT_SELECTORS 는 boot 시작부(findContentRoot 호출 직전)에 정의되어 있다 */
		function isVisibleEl(node) {
			if (!node || !node.getBoundingClientRect) return false;
			try {
				var cs = window.getComputedStyle ? window.getComputedStyle(node) : null;
				if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
			} catch (e) {}
			return true;
		}

		function findContentRoot() {
			var i, j, nodes, best, bestLen, len, node, txt;
			for (i = 0; i < CONTENT_SELECTORS.length; i++) {
				try { nodes = document.querySelectorAll(CONTENT_SELECTORS[i]); } catch (e) { continue; }
				best = null; bestLen = 0;
				for (j = 0; j < nodes.length; j++) {
					node = nodes[j];
					if (isOurs(node)) continue;
					if (!isVisibleEl(node)) continue;
					txt = (node.textContent || '').replace(/[\s\u00a0]+/g, ' ').trim();
					len = txt.length;
					if (len < 10) continue;
					if (len > bestLen) { bestLen = len; best = node; }
				}
				if (best) return best;
			}
			/* 본문 상자를 찾지 못하면 페이지 전체(body)를 쓴다 — 우리 UI 안의 선택은 isOurs 로 걸러 낸다 */
			return document.body;
		}

		function contentRoot() {
			if (!body) return null;
			/* 본문 상자가 바깥 래퍼(.rd_body 등)로 잡혔고 안에 라이믹스 본문 상자(.rhymix_content/.xe_content)가
			   하나뿐이면 그 안만 쓴다. 아니면 잡은 상자를 그대로 쓴다. */
			var inner = body.querySelectorAll ? body.querySelectorAll('.rhymix_content, .xe_content') : [];
			if (inner && inner.length === 1 && inner[0] !== body && body.contains(inner[0])) {
				var t = (inner[0].textContent || '').replace(/[\s\u00a0]+/g, ' ').trim();
				if (t.length >= 10 && !isOurs(inner[0])) return inner[0];
			}
			return body;
		}

		function linesOfRange(r0) {
			var map = buildLineMap(contentRoot() || body);
			var n = map.flat.length;
			var sp = boundaryPos(r0.startContainer, r0.startOffset, map);
			var ep = boundaryPos(r0.endContainer, r0.endOffset, map);
			var st = (sp >= 0 && sp <= n) ? map.posLine[sp] : 0;
			var en = (ep >= 0 && ep <= n) ? map.posLine[ep] : 0;
			/* 끝 위치가 다음 줄의 첫 글자면 선택된 마지막 글자가 속한 앞 줄로 당긴다 */
			if (ep > 0 && ep <= n && map.flat.charAt(ep - 1) === '\n') {
				var prev = map.posLine[ep - 1];
				if (prev) en = prev;
			}
			if (!st && en) st = en;
			if (!en && st) en = st;
			return { start: st, end: en };
		}

		function makeLoc(title, lineLabel) {
			if (title && lineLabel) return (title + ' · ' + lineLabel).slice(0, MAX_LOC);
			if (title) return title.slice(0, MAX_LOC);
			return lineLabel || '';
		}

		/* 본문 줄 번호 표시 레이어는 이 애드온에서는 쓰지 않는다(범용 스킨의 여백을 건드리지 않게).
		   줄 번호(loc 의 "N째 줄") 계산에 쓰는 buildLineMap 은 그대로 쓴다. */
		/* 펴진 문자열(flat) 위치 -> 원래 텍스트 노드·오프셋 (entries 는 문서 순서) */
		function flatPosToDom(map, idx) {
			var es = map.entries, lo = 0, hi = es.length - 1;
			while (lo <= hi) {
				var mid = (lo + hi) >> 1;
				var e = es[mid];
				var len = e.node.nodeValue ? e.node.nodeValue.length : 0;
				if (idx < e.base) hi = mid - 1;
				else if (idx >= e.base + len) lo = mid + 1;
				else return { node: e.node, offset: idx - e.base };
			}
			return null;
		}

		/* ------------------------------------------------------------ 불러오기·저장 */
		function normalize(it) {
			return {
				id: (it && it.id) ? String(it.id) : genId(),
				loc: (it && typeof it.loc === 'string') ? it.loc : '',
				t: (it && typeof it.t === 'string') ? it.t : '',
				edit: (it && typeof it.edit === 'string') ? it.edit : '',
				at: (it && Number(it.at)) ? Number(it.at) : 0,
				del: (it && (it.del === true || Number(it.del) === 1)) ? true : false
			};
		}

		function load() {
			if (loaded) return Promise.resolve();
			if (loadPromise) return loadPromise;
			setStatus('불러오는 중…', 'is-save');
			loadPromise = request(cfg.api + '?srl=' + encodeURIComponent(cfg.srl))
				.then(function (res) {
					if (res.status === 401 || res.status === 403) throw new Error('권한이 없습니다');
					if (!res.ok) throw new Error('HTTP ' + res.status);
					return res.json();
				})
				.then(function (json) {
					if (!json || !json.ok) throw new Error((json && json.message) || '불러오지 못했습니다');
					items = (Array.isArray(json.items) ? json.items : []).map(normalize);
					/* 최신순: 새 메모가 맨 위에 오게 시각 내림차순으로 세운다 */
					items.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
					canUndo = !!json.can_undo;
					undoAt = Number(json.undo_at) || 0;
					updateUndoBtn();
					loaded = true;
					loadPromise = null;
					render();
					setStatus('서버에 저장됨', 'is-ok');
				})
				.catch(function (err) {
					loadPromise = null;
					setStatus((err && err.message) || '불러오지 못했습니다', 'is-err');
				});
			return loadPromise;
		}

		function payload() {
			/* ＋ 새 메모로 막 추가해 아직 아무것도 안 쓴 빈 항목은 서버로 보내지 않는다 */
			var out = [];
			items.forEach(function (it) {
				if (it.fresh && it.t === '' && it.edit === '') return;
				out.push({ id: it.id, loc: it.loc || '', t: it.t, edit: it.edit || '', at: it.at, del: it.del ? 1 : 0 });
			});
			return out;
		}

		function scheduleSave(delay) {
			dirty = true;
			setStatus('저장 중…', 'is-save');
			clearTimeout(saveTimer);
			saveTimer = window.setTimeout(saveNow, typeof delay === 'number' ? delay : DEBOUNCE);
		}
		function flushSave() {
			if (!dirty) return;
			clearTimeout(saveTimer);
			saveNow();
		}
		function resolveSaveWaiters(ok) {
			var w = saveWaiters;
			saveWaiters = [];
			for (var i = 0; i < w.length; i++) { try { w[i](ok); } catch (e) {} }
		}
		/* 메모 변경분이 모두 서버에 저장된 뒤에 cb(true) — 실패면 cb(false) */
		function whenSaved(cb) {
			if (!loaded) { load().then(function () { if (loaded) whenSaved(cb); else cb(false); }); return; }
			if (!saving && !dirty) { cb(true); return; }
			saveWaiters.push(cb);
			if (!saving && dirty) { clearTimeout(saveTimer); saveNow(); }
		}
		function saveNow() {
			if (saving) { saveAgain = true; return; }
			if (!loaded) { dirty = true; return; }
			saving = true;
			dirty = false;
			setStatus('저장 중…', 'is-save');
			request(cfg.api, { method: 'POST', json: { srl: Number(cfg.srl), items: payload() } })
				.then(function (res) {
					if (!res.ok) {
						return res.json().catch(function () { return null; }).then(function (j) {
							throw new Error((j && j.message) || ('HTTP ' + res.status));
						});
					}
					return res.json();
				})
				.then(function (json) {
					if (!json || !json.ok) throw new Error((json && json.message) || '저장하지 못했습니다');
					saving = false;
					setStatus('저장됨', 'is-ok');
					if (saveAgain || dirty) { saveAgain = false; saveNow(); }
					else resolveSaveWaiters(true);
				})
				.catch(function (err) {
					saving = false;
					dirty = true;
					saveAgain = false;
					setStatus('저장 안 됨 — ' + ((err && err.message) || '다시 시도해 주세요'), 'is-err');
					resolveSaveWaiters(false);
				});
		}

		/* ------------------------------------------------------------ 그리기 */
		function grow(ta) {
			if (!ta) return;
			ta.style.height = 'auto';
			/* v1.3.1: 키보드가 올라오면 visualViewport 가 줄어든다 — 그 보이는 높이를 기준으로 최대 높이를 잡는다 */
			var vh = window.innerHeight || 700;
			if (window.visualViewport && window.visualViewport.height) vh = Math.min(vh, window.visualViewport.height);
			var max = Math.round(vh * 0.4);
			var h = Math.max(ta.scrollHeight + 2, 44);
			ta.style.height = Math.min(h, max) + 'px';
		}
		function growAll() {
			if (panel.hidden) return;
			var taps = listEl.querySelectorAll('.mhm-memo-ta');
			for (var i = 0; i < taps.length; i++) grow(taps[i]);
		}

		/* ------------------------------------------------------------ 모바일 수정 마침 닫기 · 키보드 위로 올리기 (v1.3.1)
		   · 모바일 시트(≤1099px)에서는 메모의 원문/수정글을 고친 뒤 입력칸 밖을 누르거나 키보드를 닫아
		     포커스가 빠지면, 저장이 끝난 뒤 메모판을 닫아 본문을 가리지 않게 한다.
		     메모판 안의 버튼·다른 입력칸을 누른 blur([게시글에 반영] 등)는 닫지 않는다. 넓은 화면은 그대로 둔다.
		   · 키보드가 올라오면 고정 시트(bottom:0)의 최하단이 키보드 뒤로 숨는다. visualViewport 로 키보드 높이를 재
		     시트를 키보드 위로 올리고(--mhm-memo-kb) 높이를 보이는 영역 안에 맞춘다(--mhm-memo-vv). */
		function isSheetLayout() {
			try { if (window.matchMedia) return window.matchMedia('(max-width: 1099px)').matches; } catch (e) {}
			return (window.innerWidth || 0) <= 1099;
		}

		function markDown(e) {
			var t = e && e.target;
			lastDown.t = Date.now();
			lastDown.inPanel = !!(t && panel && panel.contains(t));
			lastDown.toggle = !!(t && t.closest && t.closest('#mhm-memo-tg'));
		}

		function onMemoFieldBlur(ta, e) {
			var edited = !!ta._mhmEdited;
			ta._mhmEdited = false;
			if (!edited || !open || !isSheetLayout()) return;
			var rt = e && e.relatedTarget;
			if (rt && ((panel && panel.contains(rt)) || (rt.closest && rt.closest('#mhm-memo-tg')))) return;   /* 다른 입력칸·토글 버튼으로 옮겨 간 것 */
			var down = { t: lastDown.t, inPanel: lastDown.inPanel, toggle: lastDown.toggle };
			lastDown.t = 0;
			var recent = down.t > 0 && (Date.now() - down.t) < 600;
			if (recent && (down.inPanel || down.toggle)) return;   /* 메모판 안 버튼·토글 버튼을 누른 것 */
			if (recent) swallowClickUntil = Date.now() + 700;   /* 바깥을 누른 한 번의 탭은 닫기에만 쓴다 */
			whenSaved(function (ok) {
				if (ok && open) setOpen(false, true);
			});
		}

		function vvMetrics() {
			var vv = window.visualViewport;
			var innerH = window.innerHeight || 0;
			if (!vv || !vv.height) return { kb: 0, vh: innerH };
			if (Math.abs((vv.scale || 1) - 1) > 0.01) return { kb: 0, vh: innerH };   /* 손가락 확대로 줄어든 것은 키보드가 아니다 */
			var kb = Math.round(innerH - vv.height - (vv.offsetTop || 0));
			if (kb < 60) return { kb: 0, vh: innerH };
			return { kb: kb, vh: Math.round(vv.height) };
		}

		function revealActiveInPanel() {
			var ae = document.activeElement;
			if (!ae || !panel.contains(ae) || !ae.closest) return;
			var sc = ae.closest('.mhm-memo-notes-list, .mhm-memo-list, .mhm-memo-ap-list');
			if (!sc) return;
			window.requestAnimationFrame(function () {
				if (!panel.contains(ae)) return;
				var cr = sc.getBoundingClientRect(), er = ae.getBoundingClientRect();
				var pad = 10;
				if (er.bottom > cr.bottom - pad) sc.scrollTop += (er.bottom - cr.bottom) + pad + 4;
				else if (er.top < cr.top + pad) sc.scrollTop -= (cr.top + pad) - er.top;
			});
		}

		function syncViewport() {
			var m = vvMetrics();
			var rootEl = document.documentElement;
			if (m.kb > 0) {
				rootEl.style.setProperty('--mhm-memo-kb', m.kb + 'px');
				rootEl.style.setProperty('--mhm-memo-vv', m.vh + 'px');
				rootEl.classList.add('mhm-memo-kb');
			} else {
				rootEl.style.removeProperty('--mhm-memo-kb');
				rootEl.style.removeProperty('--mhm-memo-vv');
				rootEl.classList.remove('mhm-memo-kb');
			}
			if (open) {
				growNotesAll();
				growAll();
				revealActiveInPanel();
			}
		}

		function mkAct(act, label, iconId, isDel) {
			var b = document.createElement('button');
			b.type = 'button';
			b.className = 'mhm-memo-act' + (isDel ? ' is-del' : '');
			b.setAttribute('data-act', act);
			b.setAttribute('aria-label', label);
			b.setAttribute('title', label);
			if (iconId) b.appendChild(icon(iconId, 13));
			var sp = document.createElement('span');
			sp.textContent = label;
			sp.className = 'mhm-memo-act-tx';
			b.appendChild(sp);
			return b;
		}

		function copyText(text, btnEl, label) {
			var sp = btnEl ? btnEl.querySelector('.mhm-memo-act-tx') : null;
			var orig = label || (sp ? sp.textContent : '');
			var done = function (ok) {
				if (!sp) return;
				sp.textContent = ok ? '복사됨' : '복사 실패';
				window.setTimeout(function () { sp.textContent = orig; }, 1300);
			};
			if (navigator.clipboard && navigator.clipboard.writeText) {
				navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallbackCopy(text)); });
			} else {
				done(fallbackCopy(text));
			}
		}
		function fallbackCopy(text) {
			try {
				var ta = document.createElement('textarea');
				ta.value = text;
				ta.setAttribute('readonly', '');
				ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
				document.body.appendChild(ta);
				ta.select();
				var ok = document.execCommand('copy');
				document.body.removeChild(ta);
				return ok;
			} catch (e) { return false; }
		}

		/* v0.2.37: [메모판에 담기] 는 고른 글을 클립보드에도 같이 복사한다.
		   fallbackCopy 의 execCommand('copy') 가 일으키는 copy 이벤트로 메모가 두 번 담기지 않도록,
		   suppressCopy 가 켜져 있는 동안의 copy 이벤트(onCopy)는 무시한다. */
		function copyForSelection(text, done) {
			if (!text) return;
			suppressCopy = true;
			var release = function (ok) { suppressCopy = false; if (done) { try { done(ok); } catch (e) {} } };
			try {
				if (navigator.clipboard && navigator.clipboard.writeText) {
					navigator.clipboard.writeText(text).then(
						function () { release(true); },
						function () { var ok = false; try { ok = fallbackCopy(text); } finally { release(ok); } }
					);
					return;
				}
			} catch (e) {}
			var ok = false;
			try { ok = fallbackCopy(text); } finally { release(ok); }
		}

		/* v1.3.7: 모든 카드의 [같이 채우기] 체크 상태를 전역 설정 addSame 에 맞춘다 */
		function syncAddSame() {
			if (!listEl) return;
			var bs = listEl.querySelectorAll('.mhm-memo-samechk');
			for (var i = 0; i < bs.length; i++) bs[i].checked = addSame;
		}

		function card(it) {
			var wrap = document.createElement('div');
			wrap.className = 'mhm-memo-it';
			wrap.setAttribute('data-id', it.id);

			/* 상단 바: 위치 라벨 + 삭제(×) */
			var head = document.createElement('div');
			head.className = 'mhm-memo-it-hd';
			var loc = document.createElement('span');
			loc.className = 'mhm-memo-loc';
			if (it.loc) {
				loc.appendChild(pinIcon());
				var lt = document.createElement('span');
				lt.className = 'mhm-memo-loc-tx';
				lt.textContent = it.loc;
				loc.appendChild(lt);
			} else {
				loc.classList.add('is-empty');
				loc.textContent = '위치 기록 없음';
			}
			var del = document.createElement('button');
			del.type = 'button';
			del.className = 'mhm-memo-act is-del mhm-memo-del';
			del.setAttribute('data-act', 'del');
			del.setAttribute('aria-label', '삭제');
			del.setAttribute('title', '삭제');
			del.appendChild(icon('mhm-i-trash', 13));
			del.addEventListener('click', function () { removeItem(it.id); });
			head.appendChild(loc);
			head.appendChild(del);
			wrap.appendChild(head);

			/* 원문 */
			var lb1 = document.createElement('div');
			lb1.className = 'mhm-memo-lb';
			lb1.textContent = '원문';
			var ta = document.createElement('textarea');
			ta.className = 'mhm-memo-ta mhm-memo-orig';
			ta.setAttribute('rows', '2');
			ta.setAttribute('maxlength', String(MAX_CHARS));
			ta.setAttribute('aria-label', '원문');
			ta.setAttribute('placeholder', '원문 (복사한 본문)');
			ta.value = it.t;
			ta.addEventListener('input', function () {
				it.t = ta.value;
				it.fresh = false;
				ta._mhmEdited = true;
				lastDown.t = 0;
				grow(ta);
				closeApplyBox();
				scheduleSave();
			});
			ta.addEventListener('focus', function () { lastDown.t = 0; });
			ta.addEventListener('blur', function (e) { flushSave(); onMemoFieldBlur(ta, e); });

			/* 수정글 — v1.1.1: [지우기] 를 체크하면 수정글을 비워 원문을 지운다(빈 문자열로 치환) */
			var lbrow = document.createElement('div');
			lbrow.className = 'mhm-memo-lbrow';
			var lb2 = document.createElement('div');
			lb2.className = 'mhm-memo-lb';
			lb2.textContent = '수정글';
			var dc = document.createElement('label');
			dc.className = 'mhm-memo-dc';
			dc.setAttribute('title', '체크하면 수정글을 비우고 원문을 빈칸으로 지웁니다');
			var dcb = document.createElement('input');
			dcb.type = 'checkbox';
			dcb.className = 'mhm-memo-delchk';
			dcb.checked = !!it.del;
			var dct = document.createElement('span');
			dct.textContent = '지우기 (비우면 삭제)';
			dc.appendChild(dcb);
			dc.appendChild(dct);
			lbrow.appendChild(lb2);
			lbrow.appendChild(dc);
			/* v1.3.7: [같이 채우기] — 켜면 [메모판에 담기] 때 원문과 수정글에 같은 글을 함께 채운다.
			   사용자 전역 설정이라 메모 항목(it)에는 저장하지 않고 모든 카드가 같은 상태를 보여 준다. */
			var sc = document.createElement('label');
			sc.className = 'mhm-memo-same';
			sc.setAttribute('title', '켜면 [메모판에 담기]를 누를 때 원문과 수정글에 같은 글을 함께 채웁니다');
			var scb = document.createElement('input');
			scb.type = 'checkbox';
			scb.className = 'mhm-memo-samechk';
			scb.checked = addSame;
			scb.addEventListener('change', function () {
				addSame = !!scb.checked;
				try { window.localStorage.setItem(KEY_ADDSAME, addSame ? '1' : '0'); } catch (e) {}
				syncAddSame();
				toast(addSame ? '담을 때 원문과 수정글을 함께 채웁니다' : '담을 때 원문만 채웁니다');
			});
			var sct = document.createElement('span');
			sct.textContent = '같이 채우기';
			sc.appendChild(scb);
			sc.appendChild(sct);
			lbrow.appendChild(sc);
			var ea = document.createElement('textarea');
			ea.className = 'mhm-memo-ta mhm-memo-edit';
			ea.setAttribute('rows', '2');
			ea.setAttribute('maxlength', String(MAX_CHARS));
			ea.setAttribute('aria-label', '수정글');
			ea.setAttribute('placeholder', '여기에 수정할 문장을 작성하세요... (지우려면 [지우기] 체크)');
			ea.value = it.edit;
			ea.disabled = !!it.del;
			dcb.addEventListener('change', function () {
				it.del = !!dcb.checked;
				it.fresh = false;
				if (it.del) {
					it.edit = '';
					ea.value = '';
					ea.disabled = true;
				} else {
					ea.disabled = false;
				}
				grow(ea);
				closeApplyBox();
				scheduleSave();
			});
			ea.addEventListener('input', function () {
				if (it.del) { it.del = false; dcb.checked = false; ea.disabled = false; }
				it.edit = ea.value;
				it.fresh = false;
				ea._mhmEdited = true;
				lastDown.t = 0;
				grow(ea);
				closeApplyBox();
				scheduleSave();
			});
			ea.addEventListener('focus', function () { lastDown.t = 0; });
			ea.addEventListener('blur', function (e) { flushSave(); onMemoFieldBlur(ea, e); });

			wrap.appendChild(lb1);
			wrap.appendChild(ta);
			wrap.appendChild(lbrow);
			wrap.appendChild(ea);

			/* 하단: 시각 + 원문→수정 + 수정글 복사 */
			var ft = document.createElement('div');
			ft.className = 'mhm-memo-it-ft';
			var tm = document.createElement('span');
			tm.className = 'mhm-memo-it-tm';
			tm.textContent = fmtTime(it.at);

			var toEdit = mkAct('toedit', '원문→수정', null, false);
			toEdit.addEventListener('click', function () {
				if (it.del) { it.del = false; dcb.checked = false; ea.disabled = false; }
				var cur = ea.value;
				if (cur !== '' && cur !== ta.value && !window.confirm('수정글에 이미 쓴 내용이 있습니다. 원문으로 바꿀까요?')) {
					try { ea.focus(); } catch (e) {}
					return;
				}
				if (cur !== ta.value) {
					ea.value = ta.value;
					it.edit = ea.value;
					it.fresh = false;
					grow(ea);
					scheduleSave(0);
				}
				try {
					ea.focus();
					ea.setSelectionRange(ea.value.length, ea.value.length);
				} catch (e) {}
			});

			var copyEdit = mkAct('copyedit', '수정글 복사', 'mhm-i-copy', false);
			copyEdit.addEventListener('click', function () {
				copyText(ea.value.trim() !== '' ? ea.value : ta.value, copyEdit, '수정글 복사');
			});

			ft.appendChild(tm);
			ft.appendChild(toEdit);
			ft.appendChild(copyEdit);
			wrap.appendChild(ft);
			return wrap;
		}

		function render() {
			listEl.textContent = '';
			items.forEach(function (it) { listEl.appendChild(card(it)); });
			setCount();
			updateApplyBtn();
			window.requestAnimationFrame(growAll);
		}

		function addItem(opts) {
			opts = opts || {};
			if (items.length >= MAX_ITEMS) {
				setStatus('메모는 최대 ' + MAX_ITEMS + '개까지', 'is-err');
				return null;
			}
			var t = (typeof opts.t === 'string') ? opts.t.replace(/\u00a0/g, ' ').trim() : '';
			if (t.length > MAX_CHARS) t = t.slice(0, MAX_CHARS);
			var edit = (typeof opts.edit === 'string') ? opts.edit.replace(/\u00a0/g, ' ') : '';
			if (edit.length > MAX_CHARS) edit = edit.slice(0, MAX_CHARS);
			var loc = (typeof opts.loc === 'string') ? opts.loc.replace(/\s+/g, ' ').trim() : '';
			if (loc.length > MAX_LOC) loc = loc.slice(0, MAX_LOC);
			var it = {
				id: genId(),
				loc: loc,
				t: t,
				edit: edit,
				at: Math.floor(Date.now() / 1000),
				del: false,
				fresh: (t === '' && edit === '')
			};
			/* 새 메모는 맨 위에 */
			items.unshift(it);
			var c = card(it);
			listEl.insertBefore(c, listEl.firstChild);
			setCount();
			closeApplyBox();
			updateApplyBtn();
			window.requestAnimationFrame(function () {
				var tas = c.querySelectorAll('.mhm-memo-ta');
				for (var i = 0; i < tas.length; i++) grow(tas[i]);
				if (c.scrollIntoView) { try { c.scrollIntoView({ block: 'nearest' }); } catch (e) { c.scrollIntoView(false); } }
				if (it.fresh) {
					var ea = c.querySelector('.mhm-memo-edit');
					if (ea && ea.focus) { try { ea.focus(); } catch (e) {} }
				}
			});
			return { it: it, el: c };
		}

		function findDuplicate(text, loc) {
			var tt = (text || '').replace(/\u00a0/g, ' ').trim();
			var ll = (loc || '').trim();
			for (var i = 0; i < items.length; i++) {
				if ((items[i].t || '').trim() === tt && (items[i].loc || '').trim() === ll) return items[i];
			}
			return null;
		}

		/* 복사·선택으로 잡은 문장을 메모판에 담는다 */
		function acceptCapture(cap, opts) {
			opts = opts || {};
			if (!cap || !cap.text) return false;
			if (findDuplicate(cap.text, cap.loc)) {
				if (opts.toast) toast('이미 메모판에 담겨 있습니다');
				return false;
			}
			/* v1.3.7: [같이 채우기] 가 켜져 있으면 수정글(edit)에도 원문과 같은 글을 함께 채운다 — 꺼져 있으면 원문만 */
			var tx = String(cap.text).replace(/\u00a0/g, ' ').trim();
			var res = addItem({ t: cap.text, edit: (addSame ? tx : ''), loc: cap.loc });
			if (!res) return false;
			if (listEl) listEl.scrollTop = 0;
			if (open) {
				var c = res.el;
				if (c && c.scrollIntoView) { try { c.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
			}
			scheduleSave(0);
			if (opts.clear) { hideSel(); clearSelection(); }
			if (opts.toast) {
				toast('메모판에 담겼습니다' + (cap.lineLabel ? ' (' + cap.lineLabel + ')' : ''));
			}
			return true;
		}

		function removeItem(id) {
			var idx = -1;
			for (var i = 0; i < items.length; i++) { if (items[i].id === id) { idx = i; break; } }
			if (idx < 0) return;
			var it = items[idx];
			if (((it.t || '').trim() !== '' || (it.edit || '').trim() !== '') && !window.confirm('이 메모를 삭제할까요?')) return;
			items.splice(idx, 1);
			var c = listEl.querySelector('.mhm-memo-it[data-id="' + id.replace(/[^a-zA-Z0-9_-]/g, '') + '"]');
			if (c && c.parentNode) c.parentNode.removeChild(c);
			setCount();
			closeApplyBox();
			updateApplyBtn();
			dirty = true;
			scheduleSave(0);
			/* v1.3.17: 메모를 지우고 저장이 끝나면 메모판을 닫는다 */
			whenSaved(function (ok) { if (ok && open) setOpen(false, true); });
		}

		/* ------------------------------------------------------------ 게시글에 반영 (v0.2.34)
		   패널 하단 [게시글에 반영] → 먼저 메모를 저장하고 본문에서 원문이 몇 곳 일치하는지 확인(check)
		   → 1곳 일치면 그 자리만, 여러 곳 일치면 건수를 보여 주고 [전체 수정]을 눌러 모두 바꾼다(apply) */
		var applyBtn = null, applyBox = null, applyListEl = null, applyNoteEl = null, applyBtnsEl = null;
		var applyBusy = false;
		var checkSha = '';	/* 마지막 [본문 확인] 때 서버가 알려 준 본문 지문 — 반영할 때 되돌려 보내 그 사이 바뀜을 막는다 */

		/* 반영 대상인지 — 원문이 있고, 수정글이 다르거나 [지우기]를 체크했을 때(빈 수정글 = 삭제) */
		function isApplyTarget(it) {
			if (!it) return false;
			if (it.fresh && it.t === '' && it.edit === '') return false;
			var t = (it.t || '').trim();
			if (t === '') return false;
			if (it.del) return true;
			var e = it.edit || '';
			return (e !== '' && e.trim() !== t);
		}

		/* 원문(t)과 수정글이 모두 있고 서로 다른 항목, 또는 [지우기] 체크 항목 */
		function applyTargets() {
			var out = [];
			items.forEach(function (it) {
				if (isApplyTarget(it)) out.push(it);
			});
			return out;
		}

		function updateApplyBtn() {
			if (!applyBtn) return;
			var n = applyTargets().length;
			applyBtn.disabled = applyBusy || n === 0;
			applyBtn.setAttribute('title', n === 0
				? '반영할 메모가 없습니다 — 수정글을 적거나 [지우기]를 체크해 주세요'
				: '메모의 원문을 게시글 본문에서 찾아 수정글로 바꿉니다([지우기]는 빈칸으로)');
		}

		function applyPayload(list, mode) {
			return list.map(function (it) {
				var o = { id: it.id, t: it.t, edit: it.edit };
				if (mode === 'only' && it.only_line !== undefined) {
					o.only_line = it.only_line;
					o.only_index = it.only_index;
				}
				return o;
			});
		}

		function clip(s, n) {
			s = (s || '').replace(/\s+/g, ' ').trim();
			return (s.length <= n) ? s : (s.slice(0, n - 1) + '…');
		}

		/* 위치(loc) 끝의 "N째 줄" 또는 "N~M째 줄" 에서 첫 줄 번호 (없으면 0) */
		function locLineOf(loc) {
			var m = String(loc || '').match(/(\d+)(?:\s*~\s*\d+)?\s*째\s*줄\s*$/);
			return m ? parseInt(m[1], 10) : 0;
		}

		/* 여러 곳 일치할 때 '지금 부분'(메모를 담은 줄)이 몇 번째 일치인지.
		   기록한 줄과 같은 줄이 있으면 그곳, 없으면 가장 가까운 줄, 줄 기록이 없으면 첫 번째 */
		function pickCurrentMatch(loc, lines) {
			var want = locLineOf(loc);
			if (!lines || !lines.length) return { idx: -1, exact: false, want: want };
			if (want > 0) {
				var i;
				for (i = 0; i < lines.length; i++) { if (Number(lines[i]) === want) return { idx: i, exact: true, want: want }; }
				var best = -1, bd = Infinity;
				for (i = 0; i < lines.length; i++) {
					var ln = Number(lines[i]) || 0;
					if (ln <= 0) continue;
					var d = Math.abs(ln - want);
					if (d < bd) { bd = d; best = i; }
				}
				if (best >= 0) return { idx: best, exact: false, want: want };
			}
			return { idx: 0, exact: true, want: want };
		}

		/* "12, 47(지금), 103째 줄" — 지금 부분만 강조해 그린다 */
		function appendLineList(el, lines, curIdx) {
			for (var i = 0; i < lines.length; i++) {
				if (i > 0) el.appendChild(document.createTextNode(', '));
				if (i === curIdx) {
					var sp = document.createElement('span');
					sp.className = 'is-cur';
					sp.textContent = String(lines[i]) + '(지금)';
					el.appendChild(sp);
				} else {
					el.appendChild(document.createTextNode(String(lines[i])));
				}
			}
			el.appendChild(document.createTextNode('째 줄'));
		}

		function mkApplyBtn(label, cls, fn) {
			var b = document.createElement('button');
			b.type = 'button';
			b.className = 'mhm-btn mhm-btn-sm ' + cls;
			b.textContent = label;
			b.addEventListener('click', fn);
			return b;
		}

		function closeApplyBox() {
			if (!applyBox) return;
			applyBox.hidden = true;
			if (applyListEl) applyListEl.textContent = '';
			if (applyBtnsEl) applyBtnsEl.textContent = '';
			if (applyNoteEl) { applyNoteEl.textContent = ''; applyNoteEl.hidden = true; }
			if (applyBtn) applyBtn.hidden = false;
			updateApplyBtn();
		}

		/* ------------------------------------------------------------ 백업 파일 관리 (v0.3.0)
		   [게시글에 반영]을 누를 때마다 서버에 쌓이는 원본 백업(files/vrs_memo/backups)을 보고 지운다. */
		function initBackups() {
			var btn = el('mhm-memo-bkb');
			var box = el('mhm-memo-bk');
			if (!btn || !box) return;
			var listEl = el('mhm-memo-bk-list');
			var sumEl = el('mhm-memo-bk-sum');
			var pruneBtn = el('mhm-memo-bk-prune');
			var clearBtn = el('mhm-memo-bk-clear');
			var purgeBtn = el('mhm-memo-bk-purge');
			var busy = false;
			/* 전체 글의 백업 정리([전체 글의 30일 지난 백업 삭제])는 최고관리자(admin 역할)에게만 보인다 */
			var canPurge = (typeof cfg.canPurge === 'boolean') ? cfg.canPurge : !!cfg.admin;
			if (canPurge && purgeBtn) purgeBtn.hidden = false;

			function fmtSize(n) {
				n = Number(n) || 0;
				if (n >= 1048576) return (n / 1048576).toFixed(1) + 'MB';
				if (n >= 1024) return Math.round(n / 1024) + 'KB';
				return n + 'B';
			}

			function paint(json) {
				var items = (json && json.items) || [];
				listEl.textContent = '';
				items.forEach(function (b) {
					var row = document.createElement('div');
					row.className = 'mhm-memo-bk-row';
					var tx = document.createElement('span');
					tx.className = 'mhm-memo-bk-tx';
					tx.textContent = b.at + ' · ' + fmtSize(b.size);
					var bts = document.createElement('span');
					bts.className = 'mhm-memo-bk-btns';
					var rest = document.createElement('button');
					rest.type = 'button';
					rest.className = 'mhm-btn mhm-btn-sm mhm-memo-bk-rest';
					rest.textContent = '복원';
					rest.setAttribute('title', '이 백업 시점의 본문으로 되돌립니다');
					rest.addEventListener('click', function () {
						if (!window.confirm('이 백업(' + b.at + ') 시점의 본문으로 되돌릴까요?\n지금 본문은 새 백업으로 저장됩니다.')) return;
						restoreBackup(b.name);
					});
					var del = document.createElement('button');
					del.type = 'button';
					del.className = 'mhm-btn mhm-btn-sm mhm-memo-bk-del';
					del.textContent = '삭제';
					del.addEventListener('click', function () {
						call({ action: 'backup_delete', name: b.name }, '백업 1개를 지웠습니다');
					});
					bts.appendChild(rest);
					bts.appendChild(del);
					row.appendChild(tx);
					row.appendChild(bts);
					listEl.appendChild(row);
				});
				if (!items.length) {
					var empty = document.createElement('p');
					empty.className = 'mhm-memo-bk-empty';
					empty.textContent = '이 글의 백업 파일이 없습니다.';
					listEl.appendChild(empty);
				}
				sumEl.textContent = items.length ? (' ' + items.length + '개 · ' + fmtSize(json.total_size)) : '';
				pruneBtn.disabled = items.length <= 5;
				clearBtn.disabled = items.length === 0;
			}

			function call(payload, doneMsg) {
				if (busy) return;
				busy = true;
				payload.srl = Number(cfg.srl);
				request(cfg.api, { method: 'POST', json: payload })
					.then(function (res) {
						return res.json().catch(function () { return null; }).then(function (j) {
							if (!res.ok || !j || !j.ok) throw new Error((j && j.message) || ('HTTP ' + res.status));
							return j;
						});
					})
					.then(function (j) {
						busy = false;
						paint(j);
						if (doneMsg) toast(doneMsg + (j.deleted > 1 ? ' (' + j.deleted + '개, ' + fmtSize(j.freed) + ')' : ''));
					})
					.catch(function (err) {
						busy = false;
						toast('백업 처리에 실패했습니다 — ' + ((err && err.message) || '다시 시도해 주세요'));
					});
			}

			btn.addEventListener('click', function () {
				var willOpen = box.hidden;
				box.hidden = !willOpen;
				btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
				/* v1.1.2: [노트] 와 [백업] 은 서로 배타적 — 백업을 열면 노트를 닫는다 */
				if (willOpen) { closeNotes(); call({ action: 'backups' }, ''); }
			});
			pruneBtn.addEventListener('click', function () {
				if (window.confirm('최근 5개만 남기고 나머지 백업을 지울까요?\n지운 백업은 되돌릴 수 없습니다.')) call({ action: 'backup_prune', keep: 5 }, '오래된 백업을 지웠습니다');
			});
			clearBtn.addEventListener('click', function () {
				if (window.confirm('이 글의 백업을 모두 지울까요?\n지운 백업은 되돌릴 수 없습니다.')) call({ action: 'backup_clear' }, '이 글의 백업을 모두 지웠습니다');
			});
			if (purgeBtn) {
				purgeBtn.addEventListener('click', function () {
					if (window.confirm('모든 글의 백업 중 30일이 지난 것을 지울까요?\n지운 백업은 되돌릴 수 없습니다.')) call({ action: 'backup_purge', days: 30 }, '오래된 백업을 정리했습니다');
				});
			}
		}

		function buildApplyFooter() {
			if (!panel || applyBtn) return;
			var ft = document.createElement('div');
			ft.className = 'mhm-memo-ft';
			ft.id = 'mhm-memo-ft';

			/* v1.1.1: 반영한 메모 자동 삭제 옵션 + 직전 수정 되돌리기 */
			var opts = document.createElement('div');
			opts.className = 'mhm-memo-opts';
			var lbl = document.createElement('label');
			lbl.className = 'mhm-memo-chk';
			lbl.setAttribute('title', '체크하면 게시글에 반영된 메모를 메모판에서 자동으로 지웁니다. 끄면 반영한 메모도 남습니다.');
			var chk = document.createElement('input');
			chk.type = 'checkbox';
			chk.id = 'mhm-memo-autodel';
			chk.checked = autoDel;
			chk.addEventListener('change', function () {
				autoDel = !!chk.checked;
				try { window.localStorage.setItem(KEY_AUTODEL, autoDel ? '1' : '0'); } catch (e) {}
				toast(autoDel ? '반영한 메모는 자동으로 지웁니다' : '반영한 메모는 남겨 둡니다');
			});
			var csp = document.createElement('span');
			csp.textContent = '반영한 메모 자동 삭제';
			lbl.appendChild(chk);
			lbl.appendChild(csp);
			var ub = document.createElement('button');
			ub.type = 'button';
			ub.id = 'mhm-memo-undo';
			ub.className = 'mhm-btn mhm-btn-sm mhm-memo-undo';
			ub.textContent = '↩ 직전 수정 되돌리기';
			ub.addEventListener('click', onUndoClick);
			opts.appendChild(lbl);
			opts.appendChild(ub);
			ft.appendChild(opts);

			var box = document.createElement('div');
			box.className = 'mhm-memo-ap';
			box.id = 'mhm-memo-ap';
			box.setAttribute('role', 'group');
			box.setAttribute('aria-label', '게시글에 반영');
			box.hidden = true;

			var hdEl = document.createElement('div');
			hdEl.className = 'mhm-memo-ap-hd';
			hdEl.textContent = '게시글에 반영';
			var listEl2 = document.createElement('div');
			listEl2.className = 'mhm-memo-ap-list';
			listEl2.id = 'mhm-memo-ap-list';
			var noteEl = document.createElement('p');
			noteEl.className = 'mhm-memo-ap-note';
			noteEl.id = 'mhm-memo-ap-note';
			noteEl.hidden = true;
			var btnsEl = document.createElement('div');
			btnsEl.className = 'mhm-memo-ap-btns';
			btnsEl.id = 'mhm-memo-ap-btns';

			box.appendChild(hdEl);
			box.appendChild(listEl2);
			box.appendChild(noteEl);
			box.appendChild(btnsEl);
			ft.appendChild(box);

			var b = document.createElement('button');
			b.type = 'button';
			b.id = 'mhm-memo-apply';
			b.className = 'mhm-btn mhm-btn-sm mhm-memo-applyb';
			b.setAttribute('aria-label', '게시글에 반영');
			b.appendChild(icon('mhm-i-check', 14));
			var tx = document.createElement('span');
			tx.className = 'mhm-memo-applyb-tx';
			tx.textContent = '게시글에 반영';
			b.appendChild(tx);
			b.addEventListener('click', onApplyClick);
			ft.appendChild(b);

			panel.appendChild(ft);
			applyFooter = ft;
			applyBtn = b;
			applyBox = box;
			applyListEl = listEl2;
			applyNoteEl = noteEl;
			applyBtnsEl = btnsEl;
			undoBtn = ub;
			updateApplyBtn();
			updateUndoBtn();
		}

		function showApplyBox(list, results) {
			if (!applyBox) return;
			var byId = {};
			list.forEach(function (it) { byId[it.id] = it; });

			if (applyListEl) applyListEl.textContent = '';
			if (applyBtnsEl) applyBtnsEl.textContent = '';
			if (applyNoteEl) { applyNoteEl.textContent = ''; applyNoteEl.hidden = true; }

			var all = [], singles = [], onlyList = [];
			var singlePlaces = 0, totalPlaces = 0, hasMulti = false, notFound = 0, multiCount = 0;
			var notes = [];

			(results || []).forEach(function (r) {
				if (!r || !r.status) return;
				if (r.status !== 'single' && r.status !== 'multi') {
					if (r.status === 'not_found') notFound++;
					return;
				}
				var src = byId[r.id] || { id: r.id, t: r.t, edit: r.edit, loc: '', del: r.edit === '' };
				var lines = Array.isArray(r.lines) ? r.lines : [];
				var pick = (r.status === 'multi') ? pickCurrentMatch(src.loc, lines) : { idx: 0, exact: true, want: 0 };
				if (r.status === 'multi' && !pick.exact && pick.want > 0) {
					notes.push('기록한 ' + pick.want + '째 줄과 맞는 곳이 없어 가장 가까운 ' + ((pick.idx >= 0 && lines[pick.idx]) ? lines[pick.idx] : '?') + '째 줄을 지금 부분으로 봤습니다.');
				}
				var row = document.createElement('div');
				row.className = 'mhm-memo-ap-row' + (r.status === 'multi' ? ' is-multi' : '');
				var main = document.createElement('div');
				main.className = 'mhm-memo-ap-main';
				var tx = document.createElement('span');
				tx.className = 'mhm-memo-ap-tx';
				var isDel = (r.edit === '');
				var isSp = (!isDel && String(r.edit).trim() === '');
				tx.textContent = '‘' + clip(r.t, 20) + '’ → ' + (isDel ? '(삭제)' : (isSp ? '(공백으로)' : '‘' + clip(r.edit, 20) + '’'));
				tx.setAttribute('title', r.t + ' → ' + (isDel ? '(삭제)' : (isSp ? '(공백으로)' : r.edit)));
				var ct = document.createElement('span');
				ct.className = 'mhm-memo-ap-ct';
				ct.textContent = r.count + '곳 일치';
				main.appendChild(tx);
				main.appendChild(ct);
				row.appendChild(main);
				if (lines.length) {
					var ln = document.createElement('div');
					ln.className = 'mhm-memo-ap-ln';
					if (r.status === 'multi') appendLineList(ln, lines, pick.idx);
					else ln.textContent = String(lines[0]) + '째 줄';
					row.appendChild(ln);
				}
				if (applyListEl) applyListEl.appendChild(row);

				var target = { id: src.id, t: r.t, edit: r.edit, del: (!!src.del || isDel) };
				all.push(target);
				totalPlaces += r.count;
				if (r.status === 'single') {
					singles.push(target);
					singlePlaces += r.count;
					onlyList.push(target);
				} else {
					hasMulti = true;
					multiCount++;
					onlyList.push({
						id: target.id, t: target.t, edit: target.edit, del: target.del,
						only_line: (pick.idx >= 0 && lines[pick.idx]) ? Number(lines[pick.idx]) : 0,
						only_index: (pick.idx >= 0 ? pick.idx : 0)
					});
				}
			});

			if (!all.length) return;

			if (notFound > 0) notes.push('본문에서 찾지 못한 항목 ' + notFound + '개는 건너뜁니다.');
			if (notes.length && applyNoteEl) {
				applyNoteEl.hidden = false;
				applyNoteEl.textContent = notes.join(' ');
			}

			if (applyBtnsEl) {
				if (hasMulti) {
					applyBtnsEl.appendChild(mkApplyBtn('전체 수정 (' + totalPlaces + '곳 반영)', 'mhm-btn-accent mhm-memo-ap-go', function () { doApply(all, 'all'); }));
					var onlyPlaces = singlePlaces + multiCount;
					applyBtnsEl.appendChild(mkApplyBtn('지금 부분만 수정 (' + onlyPlaces + '곳)', 'mhm-btn-quiet mhm-memo-ap-sub', function () { doApply(onlyList, 'only'); }));
					if (singlePlaces > 0) {
						applyBtnsEl.appendChild(mkApplyBtn('1곳 일치만 (' + singlePlaces + '곳)', 'mhm-btn-quiet mhm-memo-ap-sub', function () { doApply(singles, 'singles'); }));
					}
				} else {
					applyBtnsEl.appendChild(mkApplyBtn('게시글에 반영 (' + totalPlaces + '곳)', 'mhm-btn-accent mhm-memo-ap-go', function () { doApply(all, 'all'); }));
				}
				applyBtnsEl.appendChild(mkApplyBtn('취소', 'mhm-btn-quiet mhm-memo-ap-cancel', closeApplyBox));
			}

			applyBtn.hidden = true;
			applyBox.hidden = false;
		}

		function handleCheckResults(results) {
			var found = 0, nf = 0;
			(results || []).forEach(function (r) {
				if (!r) return;
				if (r.status === 'single' || r.status === 'multi') found++;
				else if (r.status === 'not_found') nf++;
			});
			if (!found) {
				setStatus('본문에서 원문을 찾지 못했습니다', 'is-err');
				toast(nf ? '본문에서 원문을 찾지 못했습니다' : '반영할 메모가 없습니다');
				return;
			}
			showApplyBox(applyTargets(), results);
		}

		function onApplyClick() {
			if (applyBusy) return;
			var list = applyTargets();
			if (!list.length) { toast('반영할 메모가 없습니다'); return; }
			closeApplyBox();
			setApplyBusy(true);
			setStatus('메모 저장 중…', 'is-save');
			whenSaved(function (ok) {
				if (!ok) {
					setApplyBusy(false);
					setStatus('메모 저장에 실패했습니다', 'is-err');
					toast('메모를 저장하지 못했습니다');
					return;
				}
				var live = applyTargets();
				if (!live.length) {
					setApplyBusy(false);
					toast('반영할 메모가 없습니다');
					return;
				}
				setStatus('본문과 맞춰 보는 중…', 'is-save');
				request(cfg.api, { method: 'POST', json: { action: 'check', srl: Number(cfg.srl), items: applyPayload(live) } })
					.then(function (res) {
						if (!res.ok) {
							return res.json().catch(function () { return null; }).then(function (j) {
								throw new Error((j && j.message) || ('HTTP ' + res.status));
							});
						}
						return res.json();
					})
					.then(function (json) {
						setApplyBusy(false);
						if (!json || !json.ok) throw new Error((json && json.message) || '본문을 확인하지 못했습니다');
						setStatus('서버에 저장됨', 'is-ok');
						checkSha = json.sha1 || '';
						handleCheckResults(json.results || []);
					})
					.catch(function (err) {
						setApplyBusy(false);
						setStatus('본문 확인 실패 — ' + ((err && err.message) || '다시 시도해 주세요'), 'is-err');
						toast('본문을 확인하지 못했습니다');
					});
			});
		}

		function setApplyBusy(b) {
			applyBusy = !!b;
			if (applyBtn) applyBtn.disabled = applyBusy || applyTargets().length === 0;
			if (applyBtnsEl) {
				var bs = applyBtnsEl.querySelectorAll('button');
				for (var i = 0; i < bs.length; i++) bs[i].disabled = applyBusy;
			}
			updateUndoBtn();
		}

		/* ------------------------------------------------------------ 직전 수정 되돌리기 (v1.1.1) */
		function updateUndoBtn() {
			if (!undoBtn) return;
			undoBtn.disabled = undoBusy || applyBusy || !canUndo;
			undoBtn.setAttribute('title', canUndo
				? ('메모판으로 본문을 고치기 직전 상태로 되돌립니다' + (undoAt ? ' (' + fmtTime(undoAt) + ' 이전)' : ''))
				: '되돌릴 수정이 없습니다 — 메모판으로 게시글을 반영한 뒤에 쓸 수 있습니다');
		}

		function reloadSoon(delay) {
			window.setTimeout(function () { try { window.location.reload(); } catch (e) {} }, typeof delay === 'number' ? delay : 1200);
		}

		/* 반영 결과 중 그 항목의 모든 곳(replaced >= count)을 다 바꾼 것만 자동 삭제 대상.
		   '지금 부분만 수정'(replaced 1 < count)은 남은 곳이 있어 메모를 그대로 둔다 */
		function fullyAppliedIds(results) {
			var ids = {};
			(results || []).forEach(function (r) {
				if (!r) return;
				var cnt = Number(r.count) || 0;
				var rep = Number(r.replaced) || 0;
				if (rep > 0 && cnt > 0 && rep >= cnt) ids[r.id] = 1;
			});
			return ids;
		}

		function onUndoClick() {
			if (undoBusy || applyBusy) return;
			if (!canUndo) { toast('되돌릴 수정이 없습니다'); return; }
			if (!window.confirm('메모판으로 수정하기 직전 본문으로 되돌릴까요?\n지금 본문은 백업에 저장되고, 되돌린 뒤 새로고침됩니다.')) return;
			undoBusy = true;
			setApplyBusy(true);
			updateUndoBtn();
			setStatus('되돌리는 중…', 'is-save');
			request(cfg.api, { method: 'POST', json: { action: 'undo', srl: Number(cfg.srl) } })
				.then(function (res) {
					if (!res.ok) {
						return res.json().catch(function () { return null; }).then(function (j) {
							throw new Error((j && j.message) || ('HTTP ' + res.status));
						});
					}
					return res.json();
				})
				.then(function (json) {
					if (!json || !json.ok) throw new Error((json && json.message) || '되돌리지 못했습니다');
					undoBusy = false;
					setApplyBusy(false);
					canUndo = false;
					updateUndoBtn();
					if (open) setOpen(false, true);
					if (!json.changed) {
						setStatus('서버에 저장됨', 'is-ok');
						toast(json.message || '이미 되돌려진 상태입니다');
						return;
					}
					setStatus('되돌렸습니다', 'is-ok');
					toast('메모판으로 수정하기 직전으로 되돌렸습니다. 새로고침합니다.');
					reloadSoon(1200);
				})
				.catch(function (err) {
					undoBusy = false;
					setApplyBusy(false);
					updateUndoBtn();
					setStatus('되돌리기 실패 — ' + ((err && err.message) || '다시 시도해 주세요'), 'is-err');
					toast('되돌리지 못했습니다');
				});
		}

		/* 백업 목록의 [복원] — 그 백업 시점의 본문으로 되돌린다 */
		function restoreBackup(name) {
			if (undoBusy || applyBusy || !name) return;
			undoBusy = true;
			setApplyBusy(true);
			updateUndoBtn();
			setStatus('백업으로 되돌리는 중…', 'is-save');
			request(cfg.api, { method: 'POST', json: { action: 'restore', srl: Number(cfg.srl), name: name } })
				.then(function (res) {
					if (!res.ok) {
						return res.json().catch(function () { return null; }).then(function (j) {
							throw new Error((j && j.message) || ('HTTP ' + res.status));
						});
					}
					return res.json();
				})
				.then(function (json) {
					if (!json || !json.ok) throw new Error((json && json.message) || '백업으로 되돌리지 못했습니다');
					undoBusy = false;
					setApplyBusy(false);
					canUndo = false;
					updateUndoBtn();
					if (open) setOpen(false, true);
					if (!json.changed) {
						setStatus('서버에 저장됨', 'is-ok');
						toast(json.message || '이미 그 상태입니다');
						return;
					}
					setStatus('되돌렸습니다', 'is-ok');
					toast('백업 시점의 본문으로 되돌렸습니다. 새로고침합니다.');
					reloadSoon(1200);
				})
				.catch(function (err) {
					undoBusy = false;
					setApplyBusy(false);
					updateUndoBtn();
					setStatus('복원 실패 — ' + ((err && err.message) || '다시 시도해 주세요'), 'is-err');
					toast('백업으로 되돌리지 못했습니다');
				});
		}

		/* v0.3.2: 반영(수정) 뒤 새로고침되면 수정한 곳으로 돌아가도록, 반영 직전에 수정 대상의 화면 위치를 기억한다.
		   (viewer.js 가 sessionStorage 'mhm:memo_focus' 를 읽어 새 글을 찾아 같은 자리로 스크롤한다) */
		function normMap(text) {
			var out = '', idx = [], prevSp = true;
			for (var i = 0; i < text.length; i++) {
				var ch = text.charAt(i);
				if (ch === '\u00a0') ch = ' ';
				if (/\s/.test(ch)) {
					if (prevSp) continue;
					out += ' '; idx.push(i); prevSp = true;
				} else { out += ch; idx.push(i); prevSp = false; }
			}
			if (out.charAt(out.length - 1) === ' ') { out = out.slice(0, -1); idx.pop(); }
			return { s: out, idx: idx };
		}
		function textRectInBody(query) {
			if (!body || !query) return null;
			var map;
			try { map = buildLineMap(contentRoot() || body); } catch (e) { return null; }
			if (!map || !map.flat) return null;
			var nm = normMap(map.flat);
			var q = String(query).replace(/[\s\u00a0]+/g, ' ').trim();
			var pos = -1;
			var tries = [q];
			if (q.length > 80) tries.push(q.slice(0, 80));
			if (q.length > 36) tries.push(q.slice(0, 36));
			if (q.length > 16) tries.push(q.slice(0, 16));
			for (var ti = 0; ti < tries.length; ti++) {
				if (!tries[ti]) continue;
				pos = nm.s.indexOf(tries[ti]);
				if (pos >= 0) break;
			}
			if (pos < 0) return null;
			var a = flatPosToDom(map, nm.idx[pos]);
			if (!a) return null;
			try {
				var r0 = document.createRange();
				r0.setStart(a.node, a.offset);
				r0.setEnd(a.node, Math.min(a.offset + 1, (a.node.nodeValue || '').length));
				var rs = r0.getClientRects ? r0.getClientRects() : null;
				var rect = null;
				for (var i = 0; i < (rs ? rs.length : 0); i++) { if (rs[i].width > 0 || rs[i].height > 0) { rect = rs[i]; break; } }
				if (!rect) rect = r0.getBoundingClientRect();
				if (!rect || (!rect.width && !rect.height)) return null;
				var para = null, pidx = -1;
				var pv = window.vrsViewer;
				if (pv && pv.paras) {
					var ps = pv.paras();
					for (var pi = 0; pi < ps.length; pi++) { if (ps[pi].contains(a.node)) { para = ps[pi]; pidx = pi; break; } }
				}
				return { rect: rect, para: para, p: pidx };
			} catch (e) { return null; }
		}
		function saveMemoFocus(targets) {
			if (!targets || !targets.length) return;
			var vh = window.innerHeight || 600;
			var center = vh * 0.45;
			var best = null;
			targets.forEach(function (it) {
				var hit = textRectInBody(it.t);
				if (!hit) return;
				var d = Math.abs(hit.rect.top - center);
				if (!best || d < best.d) best = { d: d, it: it, hit: hit };
			});
			if (!best) return;
			var top = best.hit.rect.top;
			var focus = {
				srl: String(cfg.srl),
				q: (best.it.edit || '').trim(),
				old: (best.it.t || '').trim(),
				y: Math.round(top),
				r: Math.round((top / vh) * 10000) / 10000,
				vh: vh,
				p: best.hit.p,
				ts: Date.now()
			};
			try { window.sessionStorage.setItem('mhm:memo_focus', JSON.stringify(focus)); } catch (e) {}
		}

		function doApply(targets, mode) {
			if (applyBusy || undoBusy || !targets.length) return;
			var allowAll = (mode === 'all');
			setApplyBusy(true);
			setStatus('게시글에 반영하는 중…', 'is-save');
			request(cfg.api, { method: 'POST', json: { action: 'apply', srl: Number(cfg.srl), allow_all: allowAll, sha1: checkSha, items: applyPayload(targets, mode) } })
				.then(function (res) {
					if (!res.ok) {
						return res.json().catch(function () { return null; }).then(function (j) {
							throw new Error((j && j.message) || ('HTTP ' + res.status));
						});
					}
					return res.json();
				})
				.then(function (json) {
					if (!json || !json.ok) throw new Error((json && json.message) || '게시글에 반영하지 못했습니다');
					if (!json.changed) {
						setApplyBusy(false);
						setStatus('반영할 곳을 찾지 못했습니다', 'is-err');
						toast('반영할 곳을 찾지 못했습니다 — 본문이 이미 바뀌었을 수 있습니다');
						return;
					}
					setApplyBusy(false);
					closeApplyBox();
					/* 반영된 곳(수정한 곳)의 화면 위치를 기억해 두면 새로고침 뒤 그 자리로 돌아간다 */
					try { saveMemoFocus(targets); } catch (e) {}
					/* v1.1.1: [반영한 메모 자동 삭제] 가 켜져 있으면 모든 곳을 다 바꾼 메모를 메모판에서 지운다.
					   '지금 부분만 수정' 처럼 일부만 바꾼 메모는 남은 곳이 있어 그대로 둔다. */
					var removed = [];
					if (autoDel) {
						var done = fullyAppliedIds(json.results || []);
						items = items.filter(function (it) {
							if (!done[it.id]) return true;
							removed.push(it);
							var c = listEl.querySelector('.mhm-memo-it[data-id="' + String(it.id).replace(/[^a-zA-Z0-9_-]/g, '') + '"]');
							if (c && c.parentNode) c.parentNode.removeChild(c);
							return false;
						});
						if (removed.length) {
							setCount();
							updateApplyBtn();
							scheduleSave(0);
						}
					}
					/* v1.3.7: 반영을 마치면 화면 폭과 상관없이 메모판을 닫아 둔다 — 새로고침 뒤에도 다시 열리지 않는다 */
					setOpen(false, true);
					setStatus('반영됨 (' + json.changed + '곳)', 'is-ok');
					toast('게시글에 반영됐습니다 (' + json.changed + '곳)' + (removed.length ? ' · 메모 ' + removed.length + '개 자동 삭제' : '') + '. 새로고침합니다.');
					if (removed.length) whenSaved(function (ok) { reloadSoon(ok ? 120 : 900); });
					else reloadSoon(1300);
				})
				.catch(function (err) {
					setApplyBusy(false);
					setStatus('반영 실패 — ' + ((err && err.message) || '다시 시도해 주세요'), 'is-err');
					toast('게시글에 반영하지 못했습니다');
				});
		}

		/* ------------------------------------------------------------ 게시판 공통 노트 (v1.1.2)
		   게시글 하나가 아니라 게시판 하나에 붙는 자유 노트. 어느 회차를 열어도 같은 노트를 본다.
		   - [노트] 버튼으로 열고 닫는다([백업] 과 서로 배타적). 열려 있으면 수정 메모 목록·하단 반영 푸터를 숨긴다.
		   - 번호(no): 새 노트는 notesNextNo(서버 next_no)를 받아 #1, #2 … 로 늘어난다. 중간 노트를 지워도 번호는 밀리거나
		     다시 쓰이지 않는다. 번호 배지로 직접 고칠 수도 있고, 겹치면 다른 노트가 쓰는 번호라며 되돌린다(서버도 보정).
		   - 목록은 번호 내림차순(큰 번호 = 새 노트가 맨 위).
		   - 입력이 0.9초 멈추거나 blur 되면 notes_save 로 자동 저장한다. 빈 새 노트(제목·내용 둘 다 빔)는 저장하지 않는다.
		   - [게시글에 반영]·자동 삭제·되돌리기와 완전히 분리돼 있다(notes 배열과 items 배열을 섞지 않는다).
		   - 글자는 항상 textContent / .value 로만 다룬다. */

		function setNotesStatus(text, cls) {
			if (!notesStEl) return;
			notesStEl.textContent = text || '';
			notesStEl.className = 'mhm-memo-notes-st' + (cls ? ' ' + cls : '');
		}
		function genNoteId() {
			return 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
		}
		function normalizeNote(it) {
			return {
				id: (it && it.id) ? String(it.id) : genNoteId(),
				no: (it && Number(it.no) > 0) ? Math.floor(Number(it.no)) : 0,
				title: (it && typeof it.title === 'string') ? it.title.slice(0, MAX_NOTE_TITLE) : '',
				body: (it && typeof it.body === 'string') ? it.body.slice(0, MAX_NOTE_BODY) : '',
				at: (it && Number(it.at)) ? Number(it.at) : 0,
				updated: (it && Number(it.updated)) ? Number(it.updated) : ((it && Number(it.at)) ? Number(it.at) : 0),
				fresh: false
			};
		}
		function noteIsBlank(n) {
			return !n || (String(n.title || '') === '' && String(n.body || '') === '');
		}
		function notesSort() {
			notes.sort(function (a, b) {
				return ((b.no || 0) - (a.no || 0)) || ((b.updated || 0) - (a.updated || 0));
			});
		}
		function nextNoFromNotes() {
			var mx = 0;
			for (var i = 0; i < notes.length; i++) { if ((notes[i].no || 0) > mx) mx = notes[i].no || 0; }
			return mx + 1;
		}
		function visibleNotesCount() {
			var n = 0;
			for (var i = 0; i < notes.length; i++) { if (!(notes[i].fresh && noteIsBlank(notes[i]))) n++; }
			return n;
		}
		function updateNotesCount() {
			if (notesCntEl) notesCntEl.textContent = visibleNotesCount() + '개';
			if (notesEmptyEl) notesEmptyEl.hidden = notes.length > 0;
		}
		function growNotesAll() {
			if (!notesListEl) return;
			var tas = notesListEl.querySelectorAll('.mhm-note-body');
			for (var i = 0; i < tas.length; i++) grow(tas[i]);
		}
		function notesPayload() {
			/* ＋ 새 노트로 막 추가해 아직 아무것도 안 쓴 빈 노트는 서버로 보내지 않는다 */
			var out = [];
			notes.forEach(function (n) {
				if (n.fresh && noteIsBlank(n)) return;
				out.push({
					id: n.id,
					no: (n.no > 0 ? Math.floor(n.no) : 0),
					title: n.title || '',
					body: n.body || '',
					at: n.at || 0,
					updated: n.updated || 0
				});
			});
			return out;
		}
		function loadNotes() {
			if (notesLoaded) return Promise.resolve();
			if (notesLoadPromise) return notesLoadPromise;
			setNotesStatus('불러오는 중…', 'is-save');
			notesLoadPromise = request(cfg.api, { method: 'POST', json: { action: 'notes_get', srl: Number(cfg.srl) } })
				.then(function (res) {
					if (res.status === 401 || res.status === 403) throw new Error('권한이 없습니다');
					return res.json().catch(function () { return null; }).then(function (j) {
						if (!res.ok || !j || !j.ok) throw new Error((j && j.message) || ('HTTP ' + res.status));
						return j;
					});
				})
				.then(function (json) {
					notes = (Array.isArray(json.notes) ? json.notes : []).map(normalizeNote);
					notesNextNo = (Number(json.next_no) > 0) ? Math.floor(Number(json.next_no)) : nextNoFromNotes();
					notesSort();
					notesLoaded = true;
					notesLoadPromise = null;
					renderNotes();
					setNotesStatus('서버에 저장됨', 'is-ok');
				})
				.catch(function (err) {
					notesLoadPromise = null;
					setNotesStatus((err && err.message) || '불러오지 못했습니다', 'is-err');
				});
			return notesLoadPromise;
		}
		function scheduleNotesSave(delay) {
			notesDirty = true;
			setNotesStatus('저장 중…', 'is-save');
			clearTimeout(notesSaveTimer);
			notesSaveTimer = window.setTimeout(notesSaveNow, typeof delay === 'number' ? delay : DEBOUNCE);
		}
		function flushNotesSave() {
			if (!notesDirty) return;
			clearTimeout(notesSaveTimer);
			notesSaveNow();
		}
		function resolveNotesWaiters(ok) {
			var w = notesWaiters;
			notesWaiters = [];
			for (var i = 0; i < w.length; i++) { try { w[i](ok); } catch (e) {} }
		}
		function orderNoteCards() {
			if (!notesListEl) return;
			var map = {};
			var cards = notesListEl.querySelectorAll('.mhm-note-card');
			for (var i = 0; i < cards.length; i++) {
				var id = cards[i].getAttribute('data-id');
				if (id) map[id] = cards[i];
			}
			for (var j = 0; j < notes.length; j++) {
				var c = map[notes[j].id];
				if (c) notesListEl.appendChild(c);
			}
		}
		function applyServerNotes(list) {
			/* 서버가 번호를 보정했다면(중복 no 등) 화면 배지·순서에 반영한다 */
			var byId = {};
			for (var i = 0; i < list.length; i++) { if (list[i] && list[i].id) byId[list[i].id] = list[i]; }
			var corrected = 0;
			notes.forEach(function (n) {
				var sv = byId[n.id];
				if (!sv) return;
				var sno = Number(sv.no);
				if (sno > 0 && sno !== n.no) { n.no = Math.floor(sno); corrected++; }
				if (Number(sv.at) > 0 && !n.at) n.at = Number(sv.at);
				if (Number(sv.updated) > 0) n.updated = Number(sv.updated);
			});
			if (corrected) {
				notesSort();
				orderNoteCards();
				updateNotesCount();
				toast('겹친 번호를 빈 번호로 바꿨습니다');
			}
		}
		function notesSaveNow() {
			if (notesSaving) { notesSaveAgain = true; return; }
			if (!notesLoaded) { notesDirty = true; return; }
			notesSaving = true;
			notesDirty = false;
			setNotesStatus('저장 중…', 'is-save');
			request(cfg.api, { method: 'POST', json: { action: 'notes_save', srl: Number(cfg.srl), next_no: notesNextNo, notes: notesPayload() } })
				.then(function (res) {
					if (!res.ok) {
						return res.json().catch(function () { return null; }).then(function (j) {
							throw new Error((j && j.message) || ('HTTP ' + res.status));
						});
					}
					return res.json();
				})
				.then(function (json) {
					if (!json || !json.ok) throw new Error((json && json.message) || '저장하지 못했습니다');
					notesSaving = false;
					if (Array.isArray(json.notes)) applyServerNotes(json.notes);
					if (Number(json.next_no) > 0) notesNextNo = Math.floor(Number(json.next_no));
					setNotesStatus('저장됨', 'is-ok');
					if (notesSaveAgain || notesDirty) { notesSaveAgain = false; notesSaveNow(); }
					else resolveNotesWaiters(true);
				})
				.catch(function (err) {
					notesSaving = false;
					notesDirty = true;
					notesSaveAgain = false;
					setNotesStatus('저장 안 됨 — ' + ((err && err.message) || '다시 시도해 주세요'), 'is-err');
					resolveNotesWaiters(false);
				});
		}
		function noteTimeText(n) {
			return fmtTime((n && (n.updated || n.at)) || 0);
		}
		function createNoteCard(n) {
			var wrap = document.createElement('div');
			wrap.className = 'mhm-note-card';
			wrap.setAttribute('data-id', n.id);

			/* 상단: 번호 배지(#N — 직접 고칠 수 있는 입력칸) + 제목 */
			var hdEl = document.createElement('div');
			hdEl.className = 'mhm-note-hd';
			var noWrap = document.createElement('label');
			noWrap.className = 'mhm-note-no';
			noWrap.setAttribute('title', '노트 번호 — 직접 바꿀 수 있습니다');
			var hashSp = document.createElement('span');
			hashSp.className = 'mhm-note-no-hash';
			hashSp.setAttribute('aria-hidden', 'true');
			hashSp.textContent = '#';
			var noIn = document.createElement('input');
			noIn.type = 'number';
			noIn.className = 'mhm-note-no-in';
			noIn.setAttribute('min', '1');
			noIn.setAttribute('max', String(MAX_NOTE_NO));
			noIn.setAttribute('step', '1');
			noIn.setAttribute('inputmode', 'numeric');
			noIn.setAttribute('aria-label', '노트 번호');
			noIn.value = String(n.no || 1);
			noWrap.appendChild(hashSp);
			noWrap.appendChild(noIn);

			var titleIn = document.createElement('input');
			titleIn.type = 'text';
			titleIn.className = 'mhm-note-title';
			titleIn.setAttribute('maxlength', String(MAX_NOTE_TITLE));
			titleIn.setAttribute('placeholder', '제목 (선택 — 예: 7장 五화 전개)');
			titleIn.setAttribute('aria-label', '노트 제목');
			titleIn.value = n.title || '';

			hdEl.appendChild(noWrap);
			hdEl.appendChild(titleIn);
			wrap.appendChild(hdEl);

			var bodyTa = document.createElement('textarea');
			bodyTa.className = 'mhm-note-body';
			bodyTa.setAttribute('rows', '3');
			bodyTa.setAttribute('maxlength', String(MAX_NOTE_BODY));
			bodyTa.setAttribute('placeholder', '앞으로의 전개나 떠오른 문구를 적어 두세요.');
			bodyTa.setAttribute('aria-label', '노트 내용');
			bodyTa.value = n.body || '';
			wrap.appendChild(bodyTa);

			var ftEl = document.createElement('div');
			ftEl.className = 'mhm-note-ft';
			var tm = document.createElement('span');
			tm.className = 'mhm-note-time';
			tm.textContent = noteTimeText(n);
			var cp = document.createElement('button');
			cp.type = 'button';
			cp.className = 'mhm-note-act mhm-note-copy';
			cp.setAttribute('title', '노트 내용을 클립보드에 복사합니다');
			cp.appendChild(icon('mhm-i-copy', 13));
			var cpTx = document.createElement('span');
			cpTx.className = 'mhm-note-act-tx';
			cpTx.textContent = '복사';
			cp.appendChild(cpTx);
			var del = document.createElement('button');
			del.type = 'button';
			del.className = 'mhm-note-act mhm-note-del is-del';
			del.setAttribute('title', '노트 삭제');
			del.appendChild(icon('mhm-i-trash', 13));
			var dlTx = document.createElement('span');
			dlTx.className = 'mhm-note-act-tx';
			dlTx.textContent = '삭제';
			del.appendChild(dlTx);
			ftEl.appendChild(tm);
			ftEl.appendChild(cp);
			ftEl.appendChild(del);
			wrap.appendChild(ftEl);

			function touch() {
				n.fresh = false;
				n.updated = Math.floor(Date.now() / 1000);
				tm.textContent = noteTimeText(n);
			}

			var prevNo = n.no;
			function commitNo() {
				var rawNo = String(noIn.value || '').replace(/[^\d]/g, '');
				var v = rawNo === '' ? 0 : parseInt(rawNo, 10);
				if (!(v > 0) || v > MAX_NOTE_NO) {
					noIn.value = String(prevNo);
					setNotesStatus('번호는 1~' + MAX_NOTE_NO + ' 사이 숫자로 넣어 주세요', 'is-err');
					return;
				}
				if (v === prevNo) { noIn.value = String(prevNo); return; }
				var other = null;
				for (var i = 0; i < notes.length; i++) {
					if (notes[i] !== n && notes[i].no === v) { other = notes[i]; break; }
				}
				if (other) {
					noIn.value = String(prevNo);
					setNotesStatus('#' + v + ' 은(는) 다른 노트가 쓰고 있습니다', 'is-err');
					toast('#' + v + ' 은(는) 다른 노트가 쓰는 번호입니다');
					return;
				}
				n.no = v;
				prevNo = v;
				touch();
				if (v >= notesNextNo) notesNextNo = v + 1;
				notesSort();
				orderNoteCards();
				updateNotesCount();
				scheduleNotesSave(0);
				try { noIn.focus(); } catch (e) {}
			}
			noIn.addEventListener('change', commitNo);
			noIn.addEventListener('blur', commitNo);
			noIn.addEventListener('keydown', function (e) {
				if (e.key === 'Enter' || e.keyCode === 13) { e.preventDefault(); try { noIn.blur(); } catch (e2) {} }
			});

			titleIn.addEventListener('input', function () {
				n.title = titleIn.value;
				touch();
				updateNotesCount();
				scheduleNotesSave();
			});
			titleIn.addEventListener('blur', function () { flushNotesSave(); });
			bodyTa.addEventListener('input', function () {
				n.body = bodyTa.value;
				touch();
				grow(bodyTa);
				scheduleNotesSave();
			});
			bodyTa.addEventListener('blur', function () { flushNotesSave(); });

			cp.addEventListener('click', function () {
				var text = bodyTa.value;
				if (text.trim() === '') {
					setNotesStatus('복사할 내용이 없습니다', 'is-err');
					return;
				}
				var orig = '복사';
				var done = function (ok) {
					cpTx.textContent = ok ? '복사됨' : '복사 실패';
					window.setTimeout(function () { cpTx.textContent = orig; }, 1300);
				};
				if (navigator.clipboard && navigator.clipboard.writeText) {
					navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallbackCopy(text)); });
				} else {
					done(fallbackCopy(text));
				}
			});
			del.addEventListener('click', function () { removeNote(n.id); });
			return wrap;
		}
		function renderNotes() {
			if (!notesListEl) return;
			notesListEl.textContent = '';
			notes.forEach(function (n) { notesListEl.appendChild(createNoteCard(n)); });
			updateNotesCount();
			window.requestAnimationFrame(growNotesAll);
		}
		function addNote() {
			if (!notesLoaded) { loadNotes().then(function () { if (notesLoaded) addNote(); }); return null; }
			if (notes.length >= MAX_NOTES) {
				setNotesStatus('노트는 최대 ' + MAX_NOTES + '개까지', 'is-err');
				toast('노트는 최대 ' + MAX_NOTES + '개까지');
				return null;
			}
			var now = Math.floor(Date.now() / 1000);
			var no = Math.max(1, notesNextNo, nextNoFromNotes());
			notesNextNo = no + 1;
			var n = { id: genNoteId(), no: no, title: '', body: '', at: now, updated: now, fresh: true };
			notes.unshift(n);   /* 큰 번호가 맨 위 */
			var c = createNoteCard(n);
			if (notesListEl) notesListEl.insertBefore(c, notesListEl.firstChild);
			updateNotesCount();
			window.requestAnimationFrame(function () {
				var ta = c.querySelector('.mhm-note-body');
				if (ta) grow(ta);
				if (c.scrollIntoView) { try { c.scrollIntoView({ block: 'nearest' }); } catch (e) { c.scrollIntoView(false); } }
				var ti = c.querySelector('.mhm-note-title');
				if (ti && ti.focus) { try { ti.focus(); } catch (e) {} }
			});
			return n;
		}
		function renumberNotes() {
			var asc = notes.slice().sort(function (a, b) {
				var na = a.no || 0, nb = b.no || 0;
				if (na !== nb) return na - nb;
				var aa = a.at || 0, ab = b.at || 0;
				if (aa !== ab) return aa - ab;
				return String(a.id).localeCompare(String(b.id));
			});
			for (var i = 0; i < asc.length; i++) {
				asc[i].no = i + 1;
			}
			notesNextNo = asc.length + 1;
			notesSort();
		}
		function removeNote(id) {
			var idx = -1;
			for (var i = 0; i < notes.length; i++) { if (notes[i].id === id) { idx = i; break; } }
			if (idx < 0) return;
			var n = notes[idx];
			if (!noteIsBlank(n) && !window.confirm('노트 #' + n.no + '를 삭제할까요?\n남은 노트는 1번부터 다시 번호를 매깁니다.')) return;
			notes.splice(idx, 1);
			renumberNotes();
			renderNotes();
			updateNotesCount();
			scheduleNotesSave(0);
		}
		function closeNotes() {
			if (!notesOpen) return;
			setNotesOpen(false);
		}
		function setNotesOpen(next) {
			next = !!next;
			if (!notesPanel || !notesBtn) return;
			/* canNotes 가 false(글 작성자 역할만 허용)면 게시판 공통 노트는 쓸 수 없다 */
			if (next && cfg.canNotes === false) return;
			if (next) {
				/* [백업] 함과 [노트] 는 서로 배타적 — 노트를 열면 백업 함을 닫는다 */
				if (bkBoxEl) bkBoxEl.hidden = true;
				if (bkBtnEl) bkBtnEl.setAttribute('aria-expanded', 'false');
				closeApplyBox();
			}
			notesOpen = next;
			notesPanel.hidden = !notesOpen;
			panel.classList.toggle('is-notes', notesOpen);
			notesBtn.setAttribute('aria-expanded', notesOpen ? 'true' : 'false');
			notesBtn.classList.toggle('on', notesOpen);
			if (listEl) listEl.hidden = notesOpen;
			if (emptyEl) emptyEl.hidden = notesOpen || items.length > 0;
			if (applyFooter) applyFooter.hidden = notesOpen;
			if (notesOpen) {
				if (!notesLoaded) loadNotes();
				window.requestAnimationFrame(function () { growNotesAll(); });
			} else {
				flushNotesSave();
				/* 닫으면 수정 메모 목록·하단 반영 푸터를 그대로 되돌린다 */
				if (applyFooter) applyFooter.hidden = false;
				window.requestAnimationFrame(function () { growAll(); });
			}
		}
		function initNotes() {
			if (!notesBtn || !notesPanel) return;
			/* 글 작성자(본인 글) 역할로만 들어온 사용자에게는 [노트] 버튼을 숨긴다(서버 api.php 도 notes_get/notes_save 를 403 으로 막는다) */
			if (cfg.canNotes === false) {
				notesBtn.hidden = true;
				notesBtn.setAttribute('aria-hidden', 'true');
				notesPanel.hidden = true;
				return;
			}
			notesBtn.addEventListener('click', function () { setNotesOpen(!notesOpen); });
			if (notesAddBtn) notesAddBtn.addEventListener('click', function () {
				if (!notesOpen) setNotesOpen(true);
				addNote();
			});
		}

		/* ------------------------------------------------------------ 열기·닫기 */
		function updateTop() {
			if (!hd) return;
			var r = hd.getBoundingClientRect();
			var bottom = Math.max(0, Math.round(r.bottom));
			document.documentElement.style.setProperty('--mhm-memo-top', (bottom + 8) + 'px');
		}

		function shiftAs() {
			/* 넓은 화면에서 자동 스크롤 퀵메뉴(.vrs-as)가 메모판 영역과 겹치면 패널 왼쪽으로 비켜 준다.
			   v1.0.1: 퀵메뉴는 본문 오른쪽 선에 붙어 창 폭에 따라 움직이므로 화면 끝 기준이 아니라
			   실제 패널 상자와 겹치는지로 판단한다 */
			var rootEl = document.documentElement;
			rootEl.classList.remove('mhm-memo-shift-as');
			if (!open || (window.innerWidth || 0) < 1100) return;
			var as = document.querySelector('.vrs-as');
			if (!as || as.hidden) return;
			var r = as.getBoundingClientRect();
			var pr = panel ? panel.getBoundingClientRect() : null;
			if (r.width > 0 && r.height > 0 && pr && pr.width > 0 && r.right > pr.left - 8 && r.left < pr.right + 8) {
				rootEl.classList.add('mhm-memo-shift-as');
			}
		}

		function setOpen(next, remember) {
			next = !!next;
			open = next;
			panel.hidden = !open;
			document.documentElement.classList.toggle('mhm-memo-open', open);
			btn.setAttribute('aria-expanded', open ? 'true' : 'false');
			btn.classList.toggle('on', open);
			if (open) {
				updateTop();
				syncViewport();
				if (!loaded) load().then(function () { if (open) window.requestAnimationFrame(function () { growAll(); if (listEl) listEl.scrollTop = 0; }); });
				else window.requestAnimationFrame(function () { growAll(); if (listEl) listEl.scrollTop = 0; });
			} else {
				hideSel();
				closeApplyBox();
				if (notesOpen) setNotesOpen(false);
				flushNotesSave();
				flushSave();
			}
			if (remember) {
				try { window.localStorage.setItem(KEY_OPEN, open ? '1' : '0'); } catch (e) {}
			}
			shiftAs();
		}

		btn.addEventListener('click', function () { setOpen(!open, true); });
		if (xBtn) xBtn.addEventListener('click', function () { setOpen(false, true); btn.focus(); });
		if (addBtn) addBtn.addEventListener('click', function () {
			if (!open) setOpen(true, true);
			if (notesOpen) setNotesOpen(false);
			var mk = function () {
				var res = addItem({ loc: pageTitle() });
				if (res && listEl) listEl.scrollTop = 0;
			};
			if (!loaded) {
				load().then(function () { if (loaded) mk(); });
				return;
			}
			mk();
		});

		document.addEventListener('keydown', function (e) {
			if (!open) return;
			if (e.key === 'Escape' || e.key === 'Esc' || e.keyCode === 27) {
				setOpen(false, true);
				btn.focus();
			}
		});

		/* ------------------------------------------------------------ 본문 선택 → 담기 (버튼·복사) */
		function hideSel() {
			selText = ''; selLoc = ''; selLine = '';
			if (selWrap) selWrap.hidden = true;
		}

		/* 선택 구간(Range)의 글자를 화면에 보이는 줄대로 돌려준다 (v0.2.39).
		   Range.toString() 은 텍스트 노드만 이어 붙여 <br>·문단(<p>) 경계의 줄바꿈을 잃는다
		   (여러 줄을 끌어 고르면 "…있었다.벽에는…" 처럼 두 줄이 붙는다).
		   cloneContents() 조각을 buildLineMap 과 같은 규칙으로 걸어 <br> → \n, 블록 경계 → \n,
		   HTML 이 공백으로 보는 원문 개행·탭(\r\n\t)은 공백으로 편다. 빈 줄은 그대로 남긴다. */
		function rangeToText(r0) {
			var frag = null;
			try { frag = r0.cloneContents(); } catch (e) { frag = null; }
			if (!frag) {
				try { return r0.toString().replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').trim(); } catch (e2) { return ''; }
			}
			var out = '';
			/* 블록 경계·줄 끝: 이미 줄 끝이거나, 그 줄이 원문 공백뿐이면 버린다(문단 사이의 원문 개행).
			   &nbsp; 줄은 공백이 아니라 내용으로 남겨 빈 줄이 되게 한다. */
			function brk() {
				if (!out.length) return;
				var k = out.lastIndexOf('\n');
				var tail = out.slice(k + 1);
				if (tail === '') return;
				if (/^[ ]+$/.test(tail)) { out = out.slice(0, out.length - tail.length); return; }
				out += '\n';
			}
			function walk(node) {
				for (var n = node.firstChild; n; n = n.nextSibling) {
					if (n.nodeType === 3) {
						out += (n.nodeValue || '').replace(/[\r\n\t]+/g, ' ');
					} else if (n.nodeType === 1) {
						var tag = n.tagName ? n.tagName.toUpperCase() : '';
						if (tag === 'BR') { out += '\n'; continue; }
						if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE') continue;
						if (n.classList && (n.classList.contains('view_copy') || n.classList.contains('mhm-memo-skip'))) continue;
						var isBlock = BLOCK_TAGS.test(tag);
						if (isBlock) brk();
						walk(n);
						if (isBlock) brk();
					}
				}
			}
			walk(frag);
			var lines = out.split('\n');
			for (var i = 0; i < lines.length; i++) lines[i] = lines[i].replace(/\u00a0/g, ' ').replace(/^[ ]+/, '').replace(/[ ]+$/, '');
			while (lines.length && lines[0] === '') lines.shift();
			while (lines.length && lines[lines.length - 1] === '') lines.pop();
			return lines.join('\n');
		}

		/* 선택한 본문의 글자·화면 위치만 (떠 있는 버튼 표시용, 가볍게) */
		function selectionTextRect() {
			if (!body) return null;
			var sel = window.getSelection ? window.getSelection() : null;
			if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
			var r0 = sel.getRangeAt(0);
			if (!r0.toString().replace(/\u00a0/g, ' ').trim()) return null;
			if (isOurs(sel.anchorNode) || isOurs(sel.focusNode)) return null;
			if (!sel.anchorNode || !body.contains(sel.anchorNode)) return null;
			if (sel.focusNode && !body.contains(sel.focusNode)) return null;
			var text = rangeToText(r0);
			if (!text) return null;
			if (text.length > MAX_CHARS) text = text.slice(0, MAX_CHARS);
			/* v0.3.2: 선택 영역의 첫 줄(top)과 마지막 줄(bottom)을 함께 구해, 버튼을 선택 영역 밖(위 또는 아래)에 띄운다.
			   이전에는 화면에 보이는 마지막 줄 rect 하나만 써서 여러 줄을 고르면 버튼이 선택한 글자 위에 겹쳤다. */
			var rects = r0.getClientRects ? r0.getClientRects() : [];
			var first = null, last = null, vh = window.innerHeight || 0;
			for (var i = 0; i < rects.length; i++) {
				var rc = rects[i];
				if (rc.width <= 0 && rc.height <= 0) continue;
				if (rc.bottom > 0 && rc.top < vh) {
					if (!first || rc.top < first.top) first = rc;
					if (!last || rc.bottom > last.bottom) last = rc;
				}
			}
			if (!first) {
				var rr = r0.getBoundingClientRect();
				if (!rr || (rr.width <= 0 && rr.height <= 0)) return null;
				if (rr.bottom <= 0 || rr.top >= vh) return null;
				first = last = rr;
			}
			return { text: text, rect: last, first: first, last: last };
		}

		/* 선택한 본문 + 회차명 + 몇째 줄 (복사·담기용) */
		function captureSelection() {
			var base = selectionTextRect();
			if (!base) return null;
			var sel = window.getSelection ? window.getSelection() : null;
			if (!sel || sel.rangeCount === 0) return null;
			var r0 = sel.getRangeAt(0);
			var ln = { start: 0, end: 0 };
			try { ln = linesOfRange(r0); } catch (e) {}
			var lineLabel = '';
			if (ln.start) lineLabel = (ln.end && ln.end > ln.start) ? (ln.start + '~' + ln.end + '째 줄') : (ln.start + '째 줄');
			var loc = makeLoc(pageTitle(), lineLabel);
			return { text: base.text, rect: base.rect, first: base.first, last: base.last, loc: loc, lineLabel: lineLabel };
		}

		/* v1.2.5: 모바일(터치·좁은 화면) 판별 — 안드로이드·iOS 기본 선택 메뉴(복사|모두 선택|웹 검색)는
		   선택한 글자 '위'에 뜨므로, 우리 [메모판에 담기] 버튼은 터치에서는 아래쪽에 둔다. */
		function isTouchUI() {
			try { if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true; } catch (e) {}
			return (window.innerWidth || 0) <= 768;
		}

		function showSel(info) {
			if (!selWrap) return;
			selWrap.hidden = false;
			var bw = selWrap.offsetWidth || 160;
			var bh = selWrap.offsetHeight || 42;
			var vw = window.innerWidth || 360, vh = window.innerHeight || 640;
			/* v0.3.2: 여러 줄 선택이면 선택 영역 전체(first..last) 밖에 버튼을 둔다(글자 위에 겹치지 않게).
			   위에 자리가 없으면 아래로 뒤집고, 상단 바(.vrs-hd) 아래·화면 경계 안으로 보정한다.
			   v1.2.5: 터치·좁은 화면에서는 OS 기본 선택 메뉴와 겹치지 않게 선택 영역 '아래'(손잡이 높이만큼 띄운
			   rect.bottom + 46px)에 둔다. 아래에 안전한 자리가 없으면 상단 바 바로 아래에 고정한다. */
			var tr = info.first || info.rect, br = info.last || info.rect;
			var hdEl = hd || el('vrs-hd');
			var hr = hdEl ? hdEl.getBoundingClientRect() : null;
			var safeTop = (hr && hr.bottom > 0 && hr.bottom < vh * 0.5) ? Math.round(hr.bottom) + 10 : 10;
			var safeBottom = 8, GAP = 12;
			var below, top;
			if (isTouchUI()) {
				var HANDLE_GAP = 46;      /* 선택 손잡이(물방울) 아래로 넉넉히 띄운다 */
				var BOTTOM_RESERVE = Math.max(96, Math.round(vh * 0.16));   /* 바닥 사전·번역 시트가 뜰 자리 */
				below = true;
				top = br.bottom + HANDLE_GAP;
				if ((top + bh) > (vh - BOTTOM_RESERVE)) {
					/* 아래에 안전한 자리가 없으면 상단 바 바로 아래로 */
					below = false;
					top = safeTop;
				}
			} else {
				var aboveTop = tr.top - GAP - bh;      /* 위에 둘 때 버튼 윗변 */
				var belowTop = br.bottom + GAP;        /* 아래에 둘 때 버튼 윗변 */
				below = aboveTop < safeTop;
				if (below && (belowTop + bh) > (vh - safeBottom)) {
					/* 아래에도 자리가 없으면 위·아래 중 자리가 더 많은 쪽 */
					below = (tr.top - safeTop) >= (vh - br.bottom);
				}
				top = below ? belowTop : aboveTop;
				top = Math.max(safeTop, Math.min(vh - bh - safeBottom, top));
			}
			var anchor = below ? br : tr;
			var cx = anchor.left + anchor.width / 2;
			var left = Math.round(cx - bw / 2);
			left = Math.max(6, Math.min(vw - bw - 6, left));
			selWrap.style.left = left + 'px';
			selWrap.style.top = Math.round(top) + 'px';
			selWrap.style.transform = 'none';
		}

		function updateSel() {
			var cap = captureSelection();
			if (!cap) { hideSel(); return; }
			selText = cap.text;
			selLoc = cap.loc;
			selLine = cap.lineLabel;
			showSel(cap);
		}

		function addSelectionToMemo() {
			if (!selText) return;
			var text = selText;
			var cap = { text: selText, loc: selLoc, lineLabel: selLine };
			/* v1.2.18: 메모판에 담는 유일한 길 — 담고 나서 메모판을 반드시 연다(닫혀 있거나 hidden 이면 연다) */
			if (!open || panel.hidden) setOpen(true, true);
			if (notesOpen) setNotesOpen(false);
			/* v0.2.37: 클립보드에도 같이 복사 (self copy 이벤트는 suppressCopy 로 무시) */
			copyForSelection(text);
			if (!loaded) {
				load().then(function () { if (loaded) acceptCapture(cap, { toast: true, clear: true }); });
				return;
			}
			acceptCapture(cap, { toast: true, clear: true });
		}
		function clearSelection() {
			try {
				var sel = window.getSelection ? window.getSelection() : null;
				if (sel && sel.removeAllRanges) sel.removeAllRanges();
			} catch (e) {}
		}

		/* v1.2.18: 본문에서 복사(copy)하면 클립보드에만 복사한다(브라우저 기본 복사 그대로).
		   예전에는 복사하면 메모판에 자동으로 담았지만, 이제 메모판에는 [메모판에 담기] 로만 담는다.
		   복사가 됐다는 안내 토스트만 띄운다. */
		function onCopy(e) {
			if (suppressCopy) return;
			try {
				var t = e ? e.target : null;
				if (t && t.closest && (t.closest('#mhm-memo') || t.closest('.mhm-memo-sel') || t.closest('#mhm-root'))) return;
				var ae = document.activeElement;
				if (ae && (ae.tagName === 'TEXTAREA' || ae.tagName === 'INPUT')) return;
				var cap = captureSelection();
				if (!cap || !cap.text) return;
				window.setTimeout(function () {
					toast('복사했습니다' + (cap.lineLabel ? ' (' + cap.lineLabel + ')' : ''));
				}, 0);
			} catch (err) {}
		}

		function bindSelectionEvents() {
			if (selEventsOn || !body || !selWrap) return;
			selEventsOn = true;

			/* 책 넘김 모드: 본문에서 끌어 선택한 뒤 손을 떼면 click 이 와서 쪽이 넘어가 버린다.
			   선택이 남아 있으면 click 을 여기서 멈춘다(선택이 풀리면 평소처럼 쪽이 넘어간다). */
			document.addEventListener('click', function (e) {
				var t = e.target;
				if (!t || !t.closest || !t.closest('.vrs-book-win')) return;
				var sel = window.getSelection ? window.getSelection() : null;
				if (sel && !sel.isCollapsed && sel.rangeCount && sel.anchorNode && body.contains(sel.anchorNode)) {
					e.preventDefault();
					e.stopPropagation();
				}
			}, true);

			document.addEventListener('mousedown', function (e) {
				if (selWrap && selWrap.contains(e.target)) return;
				hideSel();
			}, true);

			document.addEventListener('mouseup', function (e) {
				if (selWrap && selWrap.contains(e.target)) return;
				if (panel && panel.contains(e.target)) return;
				if (btn && btn.contains(e.target)) return;
				if (isOurs(e.target)) return;
				if (!body.contains(e.target)) { hideSel(); return; }
				window.setTimeout(updateSel, 10);
			});

			document.addEventListener('touchend', function (e) {
				var t = e.target;
				if (selWrap && selWrap.contains(t)) return;
				if (panel && panel.contains(t)) return;
				if (btn && btn.contains(t)) return;
				if (isOurs(t)) return;
				if (!body.contains(t)) return;
				window.setTimeout(updateSel, 60);
			}, { passive: true });

			document.addEventListener('selectionchange', function () {
				/* 본문 안에서 선택이 생기거나 바뀌면(마우스 끌기·손가락 선택 손잡이·키보드 선택) 버튼을 보이거나 옮긴다 */
				clearTimeout(selTimer);
				selTimer = window.setTimeout(updateSel, 140);
			});

			/* 본문에서 복사하면 클립보드에만 복사 — 안내 토스트만 (v1.2.18) */
			document.addEventListener('copy', onCopy, true);

			if (selBtn) {
				selBtn.addEventListener('mousedown', function (e) { e.preventDefault(); });
				selBtn.addEventListener('click', function (e) { e.preventDefault(); addSelectionToMemo(); });
			}
			/* 터치: 버튼을 누르는 동안 선택이 풀려도 click 이 가게 한다 */
			if (selWrap) {
				selWrap.addEventListener('touchstart', function (e) {
					if (e.target === selWrap) e.preventDefault();
				}, { passive: false });
			}
		}

		/* ------------------------------------------------------------ 스크롤·크기 */
		function onScroll() {
			hideSel();
			if (scrollRaf) return;
			scrollRaf = window.requestAnimationFrame(function () {
				scrollRaf = 0;
				updateTop();
			});
		}
		window.addEventListener('scroll', onScroll, { passive: true });
		window.addEventListener('resize', function () {
			hideSel();
			updateTop();
			growAll();
			shiftAs();
			syncViewport();
		});

		/* v1.3.1: 키보드가 올라오고 내려갈 때(visualViewport 변화) 시트 위치·높이를 맞춘다 */
		if (window.visualViewport) {
			window.visualViewport.addEventListener('resize', syncViewport);
			window.visualViewport.addEventListener('scroll', syncViewport);
		}
		/* v1.3.1: blur 가 메모판 안을 누른 것인지 바깥을 누른 것인지 가린다(수정 마침 닫기) */
		document.addEventListener('pointerdown', markDown, true);
		document.addEventListener('touchstart', markDown, true);
		document.addEventListener('mousedown', markDown, true);
		document.addEventListener('click', function (e) {
			if (!swallowClickUntil || Date.now() > swallowClickUntil) { swallowClickUntil = 0; return; }
			swallowClickUntil = 0;
			var t = e.target;
			if (t && ((panel && panel.contains(t)) || (btn && btn.contains(t)))) return;
			e.preventDefault();
			e.stopPropagation();
			if (e.stopImmediatePropagation) e.stopImmediatePropagation();
		}, true);

		/* 페이지를 떠나기 직전에 남은 편집을 보낸다 */
		window.addEventListener('pagehide', function () {
			if (!(dirty && loaded) && !(notesDirty && notesLoaded)) return;
			try {
				var meta = document.querySelector("meta[name='csrf-token']");
				var token = (meta && meta.getAttribute('content')) || cfg.csrfToken || '';
				if (dirty && loaded) {
					fetch(cfg.api, {
						method: 'POST',
						credentials: 'same-origin',
						keepalive: true,
						headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
						body: JSON.stringify({ srl: Number(cfg.srl), items: payload() })
					});
					dirty = false;
				}
				if (notesDirty && notesLoaded) {
					fetch(cfg.api, {
						method: 'POST',
						credentials: 'same-origin',
						keepalive: true,
						headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
						body: JSON.stringify({ action: 'notes_save', srl: Number(cfg.srl), next_no: notesNextNo, notes: notesPayload() })
					});
					notesDirty = false;
				}
			} catch (e) {}
		});
		document.addEventListener('visibilitychange', function () {
			if (document.visibilityState === 'hidden') { flushNotesSave(); flushSave(); }
		});

		/* ------------------------------------------------------------ 시작 */
		bindSelectionEvents();
		initBackups();
		initNotes();
		buildApplyFooter();
		updateTop();
		setCount();
		var saved = null;
		try { saved = window.localStorage.getItem(KEY_OPEN); } catch (e) {}
		if (saved === '1') setOpen(true, false);
		else setOpen(false, false);
		/* 패널이 닫혀 있어도 개수·불러오기는 미리 해 둔다 (열 때 바로 보이게) */
		if (!loaded) load();
		/* 자동 스크롤 퀵메뉴는 이 스크립트보다 늦게 붙을 수 있어 한 번 더 확인한다 */
		syncViewport();
		window.setTimeout(shiftAs, 900);
	}

	/* 라이믹스 자원 통합(combined JS)으로 인라인 설정이 이 파일보다 늦게 실행될 수 있어,
	   설정 스크립트가 부르는 window.mhMemoInit() 과 DOMContentLoaded 둘 다에서 boot 를 시도한다.
	   (이미 boot 했으면 booted 로 한 번만 실행) */
	window.mhMemoInit = function () {
		try { boot(); } catch (e) {}
	};
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', window.mhMemoInit);
	else window.mhMemoInit();
})(window, document);
