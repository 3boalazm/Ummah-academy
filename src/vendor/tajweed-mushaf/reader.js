/**
 * Tajweed Mushaf Reader — by Moataz Mohammady (https://moatazmohammady.com/)
 *
 * The colour-coded Madinah Mushaf drawn as text (King Fahd Complex QCF V4
 * colour page fonts) with recitation that follows ayah by ayah: the ayah
 * being recited lights up and the pages turn by themselves.
 *
 * Works on any page: every element with [data-tajweed-mushaf] becomes a
 * reader. Its JSON config (data-tajweed-mushaf attribute):
 *   dataUrl  — folder with index.json + pages/NNN.json (page layouts)
 *   surah    — surah that opens first (1–114)
 *   reciters — recordings to offer: [{ k: key, n: name, m: style label,
 *              u: audio folder, s: "1,2,…" surahs ("" = all 114),
 *              r: mp3quran ayah-timing read id (0 = audio only) }]
 *   reciter  — key of the recording that opens first
 *   lang     — "ar" | "en" (interface language)
 *   from, to — optional passage of the opening surah: it is outlined, play
 *              starts at `from` and stops after `to`
 *   repeat   — times the passage is played (default 1, 0 = endless)
 *   lock     — true = the surah cannot be changed (homework)
 *   memo     — memorization (with from/to): { ayahRep: times each ayah,
 *              rounds: passes (0 = endless), gap: "turn" | "short" |
 *              "none" (pause after each ayah), text: "show" | "first" |
 *              "hide", controls: true = the student may change them }
 *   track    — { url, id }: POSTs { event: open|play|round } (links)
 * Events on the reader element: "tajweedmushaf:round" (detail.round) after
 * each full pass over the passage, "tajweedmushaf:done" when all passes are
 * done — e.g. to mark homework as listened.
 *
 * Page layout: pages/NNN.json = { l: lines }; a line is a list of words
 * [ "surah:ayah", glyph ], or { h: surah } (surah header) or { b: 1 }
 * (basmala). index.json = { pages: page of every ayah per surah,
 * basmala: glyphs, surahs: [ arabic, latin ] }.
 * Audio + ayah timings: mp3quran.net API (free, CORS enabled).
 * Fonts: Quran Foundation CDN (one ~100 KB font per Mushaf page).
 */
( function () {
	'use strict';

	var FONTS = 'https://verses.quran.foundation/fonts/quran/';
	var API = 'https://www.mp3quran.net/api/v3/ayat_timing';
	var LAST_PAGE = 604;

	var TEXT = {
		en: {
			surah: 'Surah',
			reciter: 'Reciter',
			play: 'Play',
			pause: 'Pause',
			prev: 'Previous page',
			next: 'Next page',
			page: 'Page',
			ayah: 'Ayah',
			of: 'of',
			follow: 'Turn the pages with the recitation',
			auto: 'Continue to the next surah',
			back: 'Back to the ayah being recited',
			loading: 'Loading…',
			loadingPage: 'Loading the Mushaf page…',
			slow: 'Slow connection: still loading…',
			retry: 'Try again',
			error: 'Could not load. Please check your connection and try again.',
			noTiming: 'This recording cannot be followed ayah by ayah; you can still read along.',
			missing: 'This reciter has not recorded this surah. Please choose another reciter.',
			synced: 'Follows the ayahs',
			audioOnly: 'Audio only',
			repEach: 'Repeat each ayah',
			rounds: 'Repeat the passage',
			gap: 'After each ayah',
			text: 'Text',
			once: 'Once',
			times: '× %d',
			endless: 'Until I stop',
			gapTurn: 'Pause for me to repeat',
			gapShort: 'Short pause',
			gapNone: 'Go straight on',
			textShow: 'Show all',
			textFirst: 'First word only',
			textHide: 'Hidden (test myself)',
			yourTurn: 'Your turn: repeat the ayah…',
			peek: 'Tap a hidden ayah to peek at it.',
		},
		ar: {
			surah: 'السورة',
			reciter: 'القارئ',
			play: 'تشغيل',
			pause: 'إيقاف مؤقت',
			prev: 'الصفحة السابقة',
			next: 'الصفحة التالية',
			page: 'صفحة',
			ayah: 'آية',
			of: 'من',
			follow: 'تقليب الصفحات مع التلاوة',
			auto: 'الانتقال للسورة التالية تلقائيًا',
			back: 'العودة للآية المتلوة',
			loading: 'جارٍ التحميل…',
			loadingPage: 'جارٍ تحميل صفحة المصحف…',
			slow: 'الاتصال بطيء: ما زال التحميل جاريًا…',
			retry: 'إعادة المحاولة',
			error: 'تعذّر التحميل. تأكد من الاتصال وحاول مرة أخرى.',
			noTiming: 'هذه التلاوة لا تدعم تتبع الآيات؛ يمكنك القراءة وتقليب الصفحات بنفسك.',
			missing: 'هذا القارئ لم يسجّل هذه السورة. اختر قارئًا آخر من فضلك.',
			synced: 'تتابع الآيات',
			audioOnly: 'صوت فقط',
			repEach: 'تكرار كل آية',
			rounds: 'تكرار المقطع',
			gap: 'بعد كل آية',
			text: 'النص',
			once: 'مرة واحدة',
			times: '× %d',
			endless: 'حتى أوقفه',
			gapTurn: 'وقفة لأردّد الآية',
			gapShort: 'وقفة قصيرة',
			gapNone: 'متابعة مباشرة',
			textShow: 'إظهار الكل',
			textFirst: 'أول كلمة فقط',
			textHide: 'مخفي (أختبر نفسي)',
			yourTurn: 'دورك: ردّد الآية…',
			peek: 'اضغط على آية مخفية لتظهر لك.',
		},
	};

	/* Shared caches (several readers on one page share downloads). ---- */
	var shared = { json: {}, fonts: {}, failed: {} };

	function pad( n ) {
		return ( '00' + n ).slice( -3 );
	}
	/** A download that hangs (stalled connection) fails after `ms` instead of waiting forever. */
	var LIMIT = 25000;
	function limit( promise, ms ) {
		return new Promise( function ( resolve, reject ) {
			var timer = window.setTimeout( function () {
				reject( new Error( 'timeout' ) );
			}, ms );
			promise.then( function ( v ) {
				window.clearTimeout( timer );
				resolve( v );
			}, function ( e ) {
				window.clearTimeout( timer );
				reject( e );
			} );
		} );
	}
	/**
	 * Try once more on failure with a fresh request (the first may be stuck).
	 * After a failure, later tries start fresh straight away.
	 */
	function twice( key, attempt ) {
		var fresh = shared.failed[ key ] ? 1 : 0;
		return attempt( fresh ).catch( function () {
			return attempt( 1 );
		} ).catch( function ( err ) {
			shared.failed[ key ] = true;
			throw err;
		} );
	}
	function getJson( url ) {
		if ( ! shared.json[ url ] ) {
			shared.json[ url ] = twice( url, function ( n ) {
				var ctrl = window.AbortController ? new window.AbortController() : null;
				var got = fetch( url + ( n ? ( url.indexOf( '?' ) === -1 ? '?' : '&' ) + 'r=' + Date.now() : '' ), ctrl ? { signal: ctrl.signal } : {} ).then( function ( res ) {
					if ( ! res.ok ) {
						throw new Error( String( res.status ) );
					}
					return res.json();
				} );
				return limit( got, LIMIT ).catch( function ( err ) {
					if ( ctrl ) {
						ctrl.abort();
					}
					throw err;
				} );
			} ).catch( function ( err ) {
				delete shared.json[ url ];
				throw err;
			} );
		}
		return shared.json[ url ];
	}
	function loadFont( family, url ) {
		if ( ! shared.fonts[ family ] ) {
			shared.fonts[ family ] = twice( family, function ( n ) {
				var face = new window.FontFace( family, 'url(' + url + ( n ? '?r=' + Date.now() : '' ) + ')', { display: 'block' } );
				document.fonts.add( face );
				return limit( face.load(), LIMIT ).catch( function ( err ) {
					document.fonts.delete( face );
					throw err;
				} );
			} ).catch( function ( err ) {
				delete shared.fonts[ family ];
				throw err;
			} );
		}
		return shared.fonts[ family ];
	}
	function pageFont( p ) {
		return loadFont( 'tmr-p' + p, FONTS + 'hafs/v4/colrv1/woff2/p' + p + '.woff2' );
	}
	function namesFont() {
		return loadFont( 'tmr-surah-names', FONTS + 'surah-names/v1/sura_names.woff2' );
	}
	function el( tag, cls, attrs ) {
		var node = document.createElement( tag );
		if ( cls ) {
			node.className = cls;
		}
		Object.keys( attrs || {} ).forEach( function ( k ) {
			node.setAttribute( k, attrs[ k ] );
		} );
		return node;
	}
	function icon( name ) {
		var paths = {
			play: 'M8 5v14l11-7z',
			pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
			left: 'M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z',
			right: 'M8.6 16.6 10 18l6-6-6-6-1.4 1.4 4.6 4.6z',
		};
		return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="' + paths[ name ] + '"/></svg>';
	}
	function store( k, v ) {
		try {
			if ( undefined === v ) {
				return window.localStorage.getItem( 'tajweedMushaf.' + k );
			}
			window.localStorage.setItem( 'tajweedMushaf.' + k, String( v ) );
		} catch ( e ) {}
		return null;
	}

	/* One reader. ----------------------------------------------------- */
	function Reader( root ) {
		var cfg = {};
		try {
			cfg = JSON.parse( root.getAttribute( 'data-tajweed-mushaf' ) || '{}' );
		} catch ( e ) {}
		var lang = 'ar' === cfg.lang ? 'ar' : 'en';
		// Ummah Academy: cfg.text overrides the interface strings (German, French, Italian).
		var T = Object.assign( {}, TEXT[ lang ], cfg.text || {} );
		var dataUrl = String( cfg.dataUrl || '' ).replace( /\/?$/, '/' );
		var reduce = window.matchMedia( '(prefers-reduced-motion: reduce)' );

		var st = {
			index: null,
			surah: Math.min( 114, Math.max( 1, parseInt( cfg.surah, 10 ) || 1 ) ),
			read: null,
			reads: [],
			ayahs: [], // [{ n, start, end, page, group }]
			timed: false,
			idx: -1,
			shown: [],
			focus: 1,
			away: false,
			key: 0,
			seen: 0,
			raf: 0,
			pass: null, // { surah, from, to, repeat, round }
		};
		var count0 = parseInt( cfg.from, 10 ) || 0;
		if ( count0 > 0 ) {
			st.pass = {
				surah: st.surah,
				from: count0,
				to: Math.max( count0, parseInt( cfg.to, 10 ) || count0 ),
				repeat: undefined === cfg.repeat ? 1 : Math.max( 0, parseInt( cfg.repeat, 10 ) || 0 ),
				round: 1,
			};
		}
		// Memorization: repeat each ayah, pause for the student, hide the text.
		var memo = null;
		if ( st.pass && cfg.memo ) {
			memo = {
				ayahRep: Math.min( 20, Math.max( 1, parseInt( cfg.memo.ayahRep, 10 ) || 1 ) ),
				gap: [ 'turn', 'short', 'none' ].indexOf( cfg.memo.gap ) !== -1 ? cfg.memo.gap : 'none',
				text: [ 'show', 'first', 'hide' ].indexOf( cfg.memo.text ) !== -1 ? cfg.memo.text : 'show',
				controls: !! cfg.memo.controls,
				rep: 0,
				handled: 0, // Ayah whose end was already handled.
				timer: 0,
				resume: null,
			};
			if ( undefined !== cfg.memo.rounds ) {
				st.pass.repeat = Math.max( 0, parseInt( cfg.memo.rounds, 10 ) || 0 );
			}
		}
		var tracked = {};
		function track( event ) {
			var t = cfg.track;
			if ( ! t || ! t.url || ( 'round' !== event && tracked[ event ] ) ) {
				return;
			}
			tracked[ event ] = true;
			var body = { event: event };
			if ( 'open' === event ) {
				body.first = store( 'seen.' + t.id ) ? 0 : 1;
				store( 'seen.' + t.id, 1 );
			}
			try {
				fetch( t.url, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify( body ),
					keepalive: true,
					credentials: 'omit',
				} ).catch( function () {} );
			} catch ( e ) {}
		}

		/* UI ---------------------------------------------------------- */
		var app = root.querySelector( '.tmr__app' ) || root;
		app.textContent = '';
		root.classList.add( 'is-ready' );
		root.setAttribute( 'dir', 'ar' === lang ? 'rtl' : 'ltr' );

		var top = el( 'div', 'tmr__top' );
		var surahLabel = el( 'label', 'tmr__field' );
		surahLabel.innerHTML = '<span>' + T.surah + '</span>';
		var surahSel = el( 'select', 'tmr__select' );
		surahLabel.appendChild( surahSel );
		var readLabel = el( 'label', 'tmr__field' );
		readLabel.innerHTML = '<span>' + T.reciter + '</span>';
		var readSel = el( 'select', 'tmr__select' );
		readLabel.appendChild( readSel );
		top.appendChild( surahLabel );
		top.appendChild( readLabel );

		var desk = el( 'div', 'tmr__desk' );
		var prevBtn = el( 'button', 'tmr__turn tmr__turn--prev', { type: 'button', 'aria-label': T.prev } );
		var nextBtn = el( 'button', 'tmr__turn tmr__turn--next', { type: 'button', 'aria-label': T.next } );
		// In the RTL Mushaf the next page is on the left.
		prevBtn.innerHTML = icon( 'right' );
		nextBtn.innerHTML = icon( 'left' );
		var book = el( 'div', 'tmr__book', { dir: 'rtl' } );
		desk.appendChild( nextBtn );
		desk.appendChild( book );
		desk.appendChild( prevBtn );

		var bar = el( 'div', 'tmr__bar' );
		var playBtn = el( 'button', 'tmr__play', { type: 'button', 'aria-label': T.play } );
		playBtn.innerHTML = '<span class="tmr__ico-play">' + icon( 'play' ) + '</span><span class="tmr__ico-pause">' + icon( 'pause' ) + '</span>';
		var now = el( 'div', 'tmr__now' );
		var nowTitle = el( 'strong', 'tmr__now-title' );
		var nowLine = el( 'span', 'tmr__now-line', { 'aria-live': 'polite' } );
		now.appendChild( nowTitle );
		now.appendChild( nowLine );
		var audio = el( 'audio', 'tmr__audio', { controls: '', preload: 'none' } );
		var tools = el( 'div', 'tmr__tools' );
		var follow = el( 'input', '', { type: 'checkbox', checked: '' } );
		var followLabel = el( 'label', 'tmr__check' );
		followLabel.appendChild( follow );
		followLabel.appendChild( document.createTextNode( ' ' + T.follow ) );
		var auto = el( 'input', '', { type: 'checkbox', checked: '' } );
		var autoLabel = el( 'label', 'tmr__check' );
		autoLabel.appendChild( auto );
		autoLabel.appendChild( document.createTextNode( ' ' + T.auto ) );
		var backBtn = el( 'button', 'tmr__back', { type: 'button', hidden: '' } );
		backBtn.textContent = T.back;
		tools.appendChild( followLabel );
		tools.appendChild( autoLabel );
		tools.appendChild( backBtn );
		var rail = el( 'div', 'tmr__rail', { 'aria-hidden': 'true' } );
		var railFill = el( 'span' );
		rail.appendChild( railFill );
		bar.appendChild( rail );
		bar.appendChild( playBtn );
		bar.appendChild( now );
		bar.appendChild( audio );
		bar.appendChild( tools );

		var note = el( 'p', 'tmr__note', { hidden: '' } );

		// Memorization settings the student may change (cfg.memo.controls).
		var memoBox = null;
		if ( memo && memo.controls ) {
			memoBox = el( 'div', 'tmr__memo' );
			var opts = {
				ayahRep: [ [ 1, T.once ], [ 2 ], [ 3 ], [ 5 ], [ 7 ], [ 10 ] ],
				rounds: [ [ 1, T.once ], [ 2 ], [ 3 ], [ 5 ], [ 10 ], [ 0, T.endless ] ],
				gap: [ [ 'turn', T.gapTurn ], [ 'short', T.gapShort ], [ 'none', T.gapNone ] ],
				text: [ [ 'show', T.textShow ], [ 'first', T.textFirst ], [ 'hide', T.textHide ] ],
			};
			Object.keys( opts ).forEach( function ( k ) {
				var label = el( 'label', 'tmr__field' );
				label.innerHTML = '<span>' + T[ 'ayahRep' === k ? 'repEach' : k ] + '</span>';
				var sel = el( 'select', 'tmr__select' );
				var have = 'rounds' === k ? st.pass.repeat : memo[ k ];
				var found = false;
				opts[ k ].forEach( function ( o ) {
					sel.appendChild( new Option( o[ 1 ] || T.times.replace( '%d', o[ 0 ] ), String( o[ 0 ] ) ) );
					found = found || String( o[ 0 ] ) === String( have );
				} );
				if ( ! found ) {
					sel.appendChild( new Option( T.times.replace( '%d', have ), String( have ) ) );
				}
				sel.value = String( have );
				sel.addEventListener( 'change', function () {
					if ( 'rounds' === k ) {
						st.pass.repeat = parseInt( sel.value, 10 ) || 0;
					} else if ( 'ayahRep' === k ) {
						memo.ayahRep = parseInt( sel.value, 10 ) || 1;
					} else {
						memo[ k ] = sel.value;
					}
					if ( 'text' === k ) {
						textMode();
					}
					status();
				} );
				label.appendChild( sel );
				memoBox.appendChild( label );
			} );
		}
		var peekNote = el( 'p', 'tmr__peek', { hidden: '' } );
		peekNote.textContent = T.peek;

		app.appendChild( top );
		if ( memoBox ) {
			app.appendChild( memoBox );
		}
		app.appendChild( peekNote );
		app.appendChild( desk );
		app.appendChild( note );
		app.appendChild( bar );

		function setNote( text ) {
			note.textContent = text || '';
			note.hidden = ! text;
		}

		/* Data ------------------------------------------------------- */
		function index() {
			return getJson( dataUrl + 'index.json' );
		}
		function page( p ) {
			return getJson( dataUrl + 'pages/' + pad( p ) + '.json' );
		}
		function surahName( n ) {
			var s = st.index && st.index.surahs[ n - 1 ];
			return s ? ( 'ar' === lang ? s[ 0 ] : s[ 1 ] ) : String( n );
		}
		function ayahCount( n ) {
			return st.index ? st.index.pages[ n - 1 ].length : 0;
		}

		/**
		 * Timings of one recording/surah → { n: { start, end } }.
		 * Repairs two known flaws of the source: (1) ayah 1 merged into
		 * the intro ("ayah 0") in a few recordings, so every label is one
		 * ayah ahead; (2) in some mujawwad recordings the separate letters
		 * opening a surah get ~0.1 s and their voice sits in ayah 2 — the
		 * two become one unit (lit together).
		 */
		function timings( read, surah ) {
			return getJson( API + '?surah=' + surah + '&read=' + read ).then( function ( list ) {
				var intro = null;
				var by = {};
				( list || [] ).forEach( function ( a ) {
					var n = +a.ayah;
					var t = { start: +a.start_time / 1000, end: +a.end_time / 1000 };
					if ( 0 === n ) {
						intro = t;
					} else if ( n > 0 ) {
						by[ n ] = t;
					}
				} );
				var total = ayahCount( surah );
				var n;
				if ( total > 1 && intro && Object.keys( by ).length === total - 1 && ! by[ total ] ) {
					var shifted = {};
					for ( n = 1; n <= total; n++ ) {
						shifted[ n ] = 1 === n ? intro : by[ n - 1 ];
					}
					by = shifted;
				}
				for ( n = 1; n < total; n++ ) {
					var a = by[ n ];
					var b = by[ n + 1 ];
					if ( a && b && a.end - a.start < 1 && Math.abs( b.start - a.end ) <= 0.5 ) {
						var group = ( a.group || [ n ] ).concat( [ n + 1 ] );
						var span = { start: a.start, end: b.end };
						group.forEach( function ( k ) {
							by[ k ] = { start: span.start, end: span.end, group: group };
						} );
					}
				}
				return by;
			} );
		}

		/* Pages ------------------------------------------------------ */
		function spread( p ) {
			if ( root.clientWidth < 760 ) {
				return [ p ];
			}
			var first = p % 2 ? p : p - 1; // Odd pages sit on the right.
			return first + 1 <= LAST_PAGE ? [ first, first + 1 ] : [ first ];
		}

		function buildPage( p ) {
			var fig = el( 'figure', 'tmr__page' + ( p <= 2 ? ' tmr__page--opening' : '' ), { 'data-page': p } );
			var sheet = el( 'div', 'tmr__sheet is-wait', { role: 'group', 'aria-label': T.page + ' ' + p } ); // Ummah Academy: role, so the label is allowed.
			fig.appendChild( sheet );
			var folio = el( 'figcaption', 'tmr__folio' );
			folio.textContent = p;
			fig.appendChild( folio );
			fill( sheet, p );
			return fig;
		}

		/** A visible loader on the sheet while its layout and font download. */
		function waiting( sheet, failed, p ) {
			sheet.textContent = '';
			sheet.classList.toggle( 'is-wait', ! failed );
			sheet.classList.toggle( 'is-error', !! failed );
			var box = el( 'div', 'tmr__loader', { role: 'status', dir: 'ar' === lang ? 'rtl' : 'ltr' } );
			if ( failed ) {
				var again = el( 'button', 'tmr__retry', { type: 'button' } );
				again.textContent = T.retry;
				again.addEventListener( 'click', function () {
					setNote( '' );
					// Every page that failed tries again.
					Array.prototype.forEach.call( book.querySelectorAll( '.tmr__sheet.is-error' ), function ( other ) {
						fill( other, +other.parentNode.getAttribute( 'data-page' ) );
					} );
				} );
				box.appendChild( again );
			} else {
				box.appendChild( el( 'span', 'tmr__spinner', { 'aria-hidden': 'true' } ) );
				var label = el( 'span', 'tmr__loader-text' );
				label.textContent = T.loadingPage;
				box.appendChild( label );
				window.setTimeout( function () {
					if ( label.isConnected ) {
						label.textContent = T.slow;
					}
				}, 8000 );
			}
			sheet.appendChild( box );
		}

		function fill( sheet, p ) {
			waiting( sheet, false, p );
			Promise.all( [ page( p ), index() ] ).then( function ( got ) {
				var data = got[ 0 ];
				var needs = [ pageFont( p ) ];
				data.l.forEach( function ( line ) {
					if ( line.h ) {
						needs.push( namesFont() );
					} else if ( line.b ) {
						needs.push( pageFont( 1 ) ); // The basmala uses page 1's glyphs.
					}
				} );
				return Promise.all( needs ).then( function () {
					return got;
				} );
			} ).then( function ( got ) {
				if ( ! sheet.isConnected ) {
					return;
				}
				var data = got[ 0 ];
				var idx = got[ 1 ];
				var seen = {};
				sheet.textContent = '';
				sheet.style.fontFamily = '"tmr-p' + p + '", serif';
				data.l.forEach( function ( line ) {
					var row;
					if ( line.h ) {
						row = el( 'div', 'tmr__head' );
						var name = el( 'span', 'tmr__name', { role: 'heading', 'aria-level': '3', 'aria-label': surahName( line.h ) } );
						// The font draws "surah" (the word سورة) and "NNN" (the name) as two
						// glyphs: two pieces so they read سورة الفاتحة, right to left.
						[ 'surah', pad( line.h ) ].forEach( function ( part ) {
							var piece = el( 'span', 'tmr__name-part', { 'aria-hidden': 'true' } );
							piece.textContent = part;
							name.appendChild( piece );
						} );
						row.appendChild( name );
					} else if ( line.b ) {
						row = el( 'div', 'tmr__line tmr__basmala', { 'aria-hidden': 'true' } );
						idx.basmala.forEach( function ( g ) {
							var w = el( 'span', 'tmr__w' );
							w.textContent = g;
							row.appendChild( w );
						} );
					} else {
						row = el( 'div', 'tmr__line' );
						line.forEach( function ( word ) {
							var key = word[ 0 ].split( ':' );
							var w = el( 'span', 'tmr__w' );
							w.textContent = word[ 1 ];
							if ( +key[ 0 ] === st.surah ) {
								var n = +key[ 1 ];
								w.className += ' tmr__ayah';
								w.setAttribute( 'data-n', n );
								if ( ! seen[ n ] ) {
									if ( idx.pages[ st.surah - 1 ][ n - 1 ] === p ) {
										w.className += ' is-first'; // The ayah's first word.
									}
									seen[ n ] = true; // One keyboard stop per ayah.
									w.setAttribute( 'tabindex', '0' );
									w.setAttribute( 'role', 'button' );
									w.setAttribute( 'aria-label', T.ayah + ' ' + n );
								} else {
									w.setAttribute( 'aria-hidden', 'true' );
								}
							} else {
								w.setAttribute( 'aria-hidden', 'true' );
							}
							row.appendChild( w );
						} );
					}
					sheet.appendChild( row );
				} );
				sheet.classList.remove( 'is-wait' );
				justify( sheet );
				marks();
			} ).catch( function () {
				if ( sheet.isConnected ) {
					waiting( sheet, true, p );
					setNote( T.error );
				}
			} );
		}

		/** Short lines (end of a surah, opening pages) are centred, not stretched. */
		function justify( sheet ) {
			Array.prototype.forEach.call( sheet.querySelectorAll( '.tmr__line' ), function ( row ) {
				row.classList.add( 'is-measure' );
				var width = row.clientWidth;
				var used = 0;
				Array.prototype.forEach.call( row.children, function ( w ) {
					used += w.getBoundingClientRect().width;
				} );
				row.classList.remove( 'is-measure' );
				if ( width ) {
					row.classList.toggle( 'is-short', used < width * 0.8 );
				}
			} );
		}

		function show( p, force ) {
			p = Math.min( LAST_PAGE, Math.max( 1, p ) );
			var pages = spread( p );
			st.focus = p;
			if ( ! force && pages.join() === st.shown.join() ) {
				marks();
				return;
			}
			var dir = st.shown.length ? ( pages[ 0 ] > st.shown[ 0 ] ? 'next' : 'prev' ) : '';
			st.shown = pages;
			book.textContent = '';
			pages.forEach( function ( n ) {
				book.appendChild( buildPage( n ) );
			} );
			book.classList.remove( 'is-turn-next', 'is-turn-prev' );
			if ( dir && ! reduce.matches ) {
				void book.offsetWidth;
				book.classList.add( 'is-turn-' + dir );
			}
			// Fetch the next pages in the background.
			spread( pages[ pages.length - 1 ] + 1 ).forEach( function ( n ) {
				if ( n <= LAST_PAGE ) {
					page( n ).catch( function () {} );
					pageFont( n ).catch( function () {} );
				}
			} );
			marks();
		}

		/* Following the recitation ----------------------------------- */
		function current() {
			return st.idx >= 0 ? st.ayahs[ st.idx ] : null;
		}
		function byN( n ) {
			return st.ayahs[ n - 1 ] && st.ayahs[ n - 1 ].start >= 0 ? st.ayahs[ n - 1 ] : null;
		}
		function endOf( a ) {
			if ( a.end > a.start ) {
				return a.end;
			}
			var next = byN( a.n + 1 );
			return next ? next.start : ( audio.duration || a.start + 5 );
		}
		function passActive() {
			return !! st.pass && st.pass.surah === st.surah && st.timed;
		}
		function emit( name, detail ) {
			var ev;
			try {
				ev = new window.CustomEvent( 'tajweedmushaf:' + name, { bubbles: true, detail: detail } );
			} catch ( e ) {
				ev = document.createEvent( 'CustomEvent' );
				ev.initCustomEvent( 'tajweedmushaf:' + name, true, false, detail );
			}
			root.dispatchEvent( ev );
		}
		/** Keeps playback inside the passage and counts the passes. */
		function passCheck() {
			if ( ! passActive() || audio.paused ) {
				return;
			}
			var first = byN( st.pass.from );
			var last = byN( st.pass.to );
			if ( ! first || ! last ) {
				return;
			}
			var t = audio.currentTime;
			if ( t < first.start - 0.5 ) {
				audio.currentTime = first.start + 0.01;
				return;
			}
			if ( memo ) {
				var a = unitAt( t );
				if ( a && a.n >= st.pass.from && a.n <= st.pass.to && a.n !== memo.handled ) {
					var unit = a.group || [ a.n ];
					var tail = byN( unit[ unit.length - 1 ] ) || a;
					if ( t >= endOf( tail ) - 0.06 ) {
						ayahEnd( a );
					}
				}
				return;
			}
			if ( t >= endOf( last ) - 0.04 ) {
				passRound();
			}
		}
		/** The timed ayah (or joined unit) playing at time t. */
		function unitAt( t ) {
			var found = null;
			for ( var i = 0; i < st.ayahs.length; i++ ) {
				if ( st.ayahs[ i ].start < 0 ) {
					continue;
				}
				if ( t >= st.ayahs[ i ].start - 0.02 ) {
					found = st.ayahs[ i ];
				} else {
					break;
				}
			}
			return found && found.group ? byN( found.group[ 0 ] ) : found;
		}
		/** Jump to an ayah's start and keep playing. */
		function playFrom( a ) {
			memo.handled = 0;
			audio.currentTime = a.start + 0.01;
			if ( audio.paused ) {
				play();
			}
			status();
		}
		/** Memorization cycle at the end of an ayah: again, next, or round. */
		function ayahEnd( a ) {
			memo.handled = a.n;
			var unit = a.group || [ a.n ];
			var lastN = unit[ unit.length - 1 ];
			memo.rep++;
			if ( memo.rep < memo.ayahRep ) {
				wait( a, function () {
					playFrom( a );
				} );
				return;
			}
			memo.rep = 0;
			if ( lastN >= st.pass.to ) {
				var again = 0 === st.pass.repeat || st.pass.round < st.pass.repeat;
				if ( ! again ) {
					passRound();
					return;
				}
				wait( a, function () {
					memo.handled = 0;
					passRound();
				} );
				return;
			}
			var next = byN( lastN + 1 );
			if ( 'none' === memo.gap || ! next ) {
				return; // The recording simply goes on.
			}
			wait( a, function () {
				playFrom( next );
			} );
		}
		/** Pause after an ayah (short, or as long as the ayah for the student to repeat it). */
		function wait( a, fn ) {
			var ms = 0;
			if ( 'short' === memo.gap ) {
				ms = 1500;
			} else if ( 'turn' === memo.gap ) {
				var unit = a.group || [ a.n ];
				ms = ( endOf( byN( unit[ unit.length - 1 ] ) || a ) - a.start ) * 1000 + 800;
			}
			if ( ! ms ) {
				fn();
				return;
			}
			memo.resume = fn;
			audio.pause();
			if ( 'turn' === memo.gap ) {
				root.classList.add( 'is-turn' );
				nowLine.textContent = T.yourTurn;
			}
			memo.timer = window.setTimeout( resume, Math.min( ms, 60000 ) );
		}
		function resume() {
			var fn = memo && memo.resume;
			cancelWait();
			if ( fn ) {
				fn();
			}
		}
		function cancelWait() {
			if ( ! memo ) {
				return;
			}
			window.clearTimeout( memo.timer );
			memo.timer = 0;
			memo.resume = null;
			root.classList.remove( 'is-turn' );
		}
		/** Text on screen while memorizing: all, first word of each ayah, or hidden. */
		function textMode() {
			var mode = memo ? memo.text : 'show';
			root.classList.toggle( 'is-text-first', 'first' === mode );
			root.classList.toggle( 'is-text-hide', 'hide' === mode );
			peekNote.hidden = 'show' === mode;
			if ( 'show' === mode ) {
				Array.prototype.forEach.call( book.querySelectorAll( '.is-revealed' ), function ( w ) {
					w.classList.remove( 'is-revealed' );
				} );
			}
		}
		/** One full pass over the passage is over: again, or done. */
		function passRound() {
			var first = byN( st.pass.from );
			emit( 'round', { round: st.pass.round, surah: st.surah, from: st.pass.from, to: st.pass.to } );
			track( 'round' );
			if ( memo ) {
				memo.rep = 0;
				memo.handled = 0;
			}
			var again = 0 === st.pass.repeat || st.pass.round < st.pass.repeat;
			if ( again ) {
				st.pass.round++;
			} else {
				audio.pause();
				emit( 'done', { rounds: st.pass.round, surah: st.surah, from: st.pass.from, to: st.pass.to } );
				st.pass.round = 1;
			}
			if ( first ) {
				audio.currentTime = first.start + 0.01;
			}
			if ( again && audio.paused ) {
				play(); // The passage ended the recording.
			}
			status();
		}

		function marks() {
			var a = current();
			var unit = a ? ( a.group || [ a.n ] ) : [];
			var pass = st.pass && st.pass.surah === st.surah ? st.pass : null;
			Array.prototype.forEach.call( book.querySelectorAll( '.tmr__ayah' ), function ( w ) {
				var k = +w.getAttribute( 'data-n' );
				w.classList.toggle( 'is-current', st.timed && unit.indexOf( k ) !== -1 );
				w.classList.toggle( 'is-passage', !! pass && k >= pass.from && k <= pass.to );
			} );
			backBtn.hidden = ! st.timed || ! a || st.shown.indexOf( a.page ) !== -1;
			status();
			if ( a && st.timed && a.n !== st.seen && follow.checked && ! audio.paused ) {
				st.seen = a.n;
				keepInView( book.querySelector( '.tmr__ayah.is-current' ) );
			}
		}

		function keepInView( w ) {
			if ( ! w ) {
				return;
			}
			var r = w.getBoundingClientRect();
			var low = window.innerHeight - Math.min( bar.offsetHeight + 24, window.innerHeight / 3 );
			if ( r.top > 60 && r.bottom < low ) {
				return;
			}
			window.scrollTo( { top: window.pageYOffset + r.top - window.innerHeight / 3, behavior: reduce.matches ? 'auto' : 'smooth' } );
		}

		function status() {
			nowTitle.textContent = ( 'ar' === lang ? 'سورة ' : '' ) + surahName( st.surah );
			var a = current();
			var text = st.shown.length ? T.page + ' ' + st.shown.join( '–' ) : '';
			if ( st.timed && ayahCount( st.surah ) ) {
				var label = a ? ( a.group ? a.group[ 0 ] + '–' + a.group[ a.group.length - 1 ] : a.n ) : 1;
				text = T.ayah + ' ' + label + ' ' + T.of + ' ' + ayahCount( st.surah ) + ( text ? ' · ' + text : '' );
			}
			if ( st.pass && st.pass.surah === st.surah ) {
				text += ' · ' + st.pass.from + '–' + st.pass.to;
				if ( 1 !== st.pass.repeat ) {
					text += ' (' + st.pass.round + ( st.pass.repeat ? '/' + st.pass.repeat : '' ) + ')';
				}
				if ( memo && memo.ayahRep > 1 && a ) {
					text += ' · ' + T.times.replace( '%d', ( memo.rep + 1 ) + '/' + memo.ayahRep );
				}
			}
			if ( memo && memo.resume && 'turn' === memo.gap ) {
				text = T.yourTurn;
			}
			nowLine.textContent = text;
		}

		function tick() {
			if ( audio.duration ) {
				railFill.style.width = ( 100 * audio.currentTime / audio.duration ).toFixed( 2 ) + '%';
			}
			if ( ! st.timed ) {
				return;
			}
			passCheck();
			var t = audio.currentTime;
			var idx = -1;
			for ( var i = 0; i < st.ayahs.length; i++ ) {
				if ( st.ayahs[ i ].start < 0 ) {
					continue;
				}
				if ( t >= st.ayahs[ i ].start ) {
					idx = i;
				} else {
					break;
				}
			}
			if ( idx === st.idx ) {
				return;
			}
			st.idx = idx;
			var a = current();
			if ( a && follow.checked && ! st.away && st.shown.indexOf( a.page ) === -1 ) {
				show( a.page );
			} else {
				marks();
			}
		}
		function loop() {
			tick();
			st.raf = audio.paused ? 0 : window.requestAnimationFrame( loop );
		}

		/** Open a surah with the chosen recording. */
		function open( autoplay ) {
			var key = ++st.key;
			var read = st.read;
			var has = ! read.s || ( ',' + read.s + ',' ).indexOf( ',' + st.surah + ',' ) !== -1;
			audio.pause();
			if ( has ) {
				audio.src = read.u + pad( st.surah ) + '.mp3';
			} else {
				audio.removeAttribute( 'src' );
				audio.load();
			}
			st.idx = -1;
			st.away = false;
			st.timed = false;
			st.ayahs = st.index.pages[ st.surah - 1 ].map( function ( p, i ) {
				return { n: i + 1, start: -1, end: -1, page: p, group: null };
			} );
			surahSel.value = String( st.surah );
			setNote( '' );
			root.classList.add( 'is-loading' );
			var opening = st.pass && st.pass.surah === st.surah && st.ayahs[ st.pass.from - 1 ];
			show( ( opening || st.ayahs[ 0 ] ).page, true );
			root.classList.remove( 'is-timed' );
			if ( ! has ) {
				root.classList.remove( 'is-loading' );
				setNote( T.missing );
				return;
			}
			if ( autoplay ) {
				play();
			}
			if ( ! read.r ) {
				root.classList.remove( 'is-loading' );
				setNote( T.noTiming );
				return;
			}
			timings( read.r, st.surah ).then( function ( by ) {
				if ( key !== st.key ) {
					return;
				}
				st.ayahs.forEach( function ( a ) {
					var t = by[ a.n ];
					if ( t ) {
						a.start = t.start;
						a.end = t.end;
						a.group = t.group || null;
					}
				} );
				st.timed = st.ayahs.some( function ( a ) {
					return a.start >= 0;
				} );
				root.classList.toggle( 'is-timed', st.timed );
				setNote( st.timed ? '' : T.noTiming );
				st.idx = -1;
				tick();
				show( st.focus, true );
			} ).catch( function () {
				if ( key === st.key ) {
					setNote( T.noTiming );
				}
			} ).then( function () {
				if ( key === st.key ) {
					root.classList.remove( 'is-loading' );
				}
			} );
		}

		function play() {
			var p = audio.play();
			if ( p && p.catch ) {
				p.catch( function () {} );
			}
		}

		function seekTo( n ) {
			if ( memo ) {
				cancelWait();
				memo.rep = 0;
				memo.handled = 0;
			}
			for ( var i = 0; i < st.ayahs.length; i++ ) {
				if ( st.ayahs[ i ].n === n && st.ayahs[ i ].start >= 0 ) {
					st.away = false;
					audio.currentTime = st.ayahs[ i ].start + 0.01;
					if ( audio.paused ) {
						play();
					}
					tick();
					return;
				}
			}
		}

		/* Events ----------------------------------------------------- */
		playBtn.addEventListener( 'click', function () {
			if ( memo && memo.resume ) {
				resume(); // Skip the pause.
				return;
			}
			if ( audio.paused ) {
				play();
			} else {
				audio.pause();
			}
		} );
		audio.addEventListener( 'play', function () {
			root.classList.add( 'is-playing' );
			playBtn.setAttribute( 'aria-label', T.pause );
			track( 'play' );
			if ( memo && memo.resume ) {
				cancelWait(); // Played from the browser's own controls.
			}
			if ( passActive() ) {
				var first = byN( st.pass.from );
				var last = byN( st.pass.to );
				var t = audio.currentTime;
				if ( first && last && ( t < first.start - 0.3 || t >= endOf( last ) - 0.05 ) ) {
					audio.currentTime = first.start + 0.01; // Start at the passage.
				}
			}
			if ( ! st.raf ) {
				st.raf = window.requestAnimationFrame( loop );
			}
		} );
		audio.addEventListener( 'pause', function () {
			root.classList.remove( 'is-playing' );
			playBtn.setAttribute( 'aria-label', T.play );
		} );
		audio.addEventListener( 'seeked', tick );
		audio.addEventListener( 'timeupdate', function () {
			if ( audio.paused ) {
				tick();
			}
		} );
		audio.addEventListener( 'ended', function () {
			if ( passActive() ) {
				var a = memo ? unitAt( audio.currentTime ) : null;
				if ( a && a.n !== memo.handled && a.n >= st.pass.from && a.n <= st.pass.to ) {
					ayahEnd( a );
				} else if ( ! memo || ! memo.resume ) {
					passRound(); // The passage ends the surah.
				}
				return;
			}
			if ( auto.checked && st.surah < 114 && ! cfg.lock ) {
				st.surah++;
				open( true );
			}
		} );
		audio.addEventListener( 'error', function () {
			if ( audio.getAttribute( 'src' ) ) {
				setNote( T.error );
			}
		} );
		surahSel.addEventListener( 'change', function () {
			st.surah = +surahSel.value;
			open( ! audio.paused );
		} );
		readSel.addEventListener( 'change', function () {
			st.reads.forEach( function ( r ) {
				if ( r.k === readSel.value ) {
					st.read = r;
				}
			} );
			store( 'reciter', st.read.k );
			open( ! audio.paused );
		} );
		book.addEventListener( 'click', function ( e ) {
			var w = e.target.closest( '.tmr__ayah' );
			if ( w && memo && 'show' !== memo.text && w.classList.contains( 'is-passage' ) ) {
				var n = w.getAttribute( 'data-n' );
				var open = ! w.classList.contains( 'is-revealed' );
				Array.prototype.forEach.call( book.querySelectorAll( '.tmr__ayah[data-n="' + n + '"]' ), function ( x ) {
					x.classList.toggle( 'is-revealed', open );
				} );
				return;
			}
			if ( w && st.timed ) {
				seekTo( +w.getAttribute( 'data-n' ) );
			}
		} );
		book.addEventListener( 'keydown', function ( e ) {
			var w = e.target.closest && e.target.closest( '.tmr__ayah' );
			if ( w && st.timed && ( 'Enter' === e.key || ' ' === e.key ) ) {
				e.preventDefault();
				seekTo( +w.getAttribute( 'data-n' ) );
			}
		} );
		book.addEventListener( 'animationend', function () {
			book.classList.remove( 'is-turn-next', 'is-turn-prev' );
		} );
		function browse( step ) {
			var pages = spread( st.focus );
			var target = step > 0 ? pages[ pages.length - 1 ] + 1 : pages[ 0 ] - 1;
			if ( target >= 1 && target <= LAST_PAGE ) {
				st.away = true;
				show( target );
			}
		}
		nextBtn.addEventListener( 'click', function () {
			browse( 1 );
		} );
		prevBtn.addEventListener( 'click', function () {
			browse( -1 );
		} );
		backBtn.addEventListener( 'click', function () {
			var a = current();
			st.away = false;
			if ( a ) {
				show( a.page );
			}
		} );
		follow.addEventListener( 'change', function () {
			var a = current();
			if ( follow.checked && a ) {
				st.away = false;
				show( a.page );
			}
		} );
		var lastWidth = 0;
		if ( window.ResizeObserver ) {
			new window.ResizeObserver( function () {
				var wide = root.clientWidth >= 760;
				if ( st.shown.length && wide !== lastWidth ) {
					show( st.focus, true );
				}
				lastWidth = wide;
			} ).observe( root );
		}

		/* Start ------------------------------------------------------ */
		nowTitle.textContent = T.loading;
		index().then( function ( idx ) {
			st.index = idx;
			st.reads = ( cfg.reciters || [] ).filter( function ( r ) {
				return r && r.k && r.u;
			} );
			st.index.surahs.forEach( function ( s, i ) {
				surahSel.appendChild( new Option( ( i + 1 ) + '. ' + ( 'ar' === lang ? s[ 0 ] : s[ 1 ] ), String( i + 1 ) ) );
			} );
			var want = store( 'reciter' ) || cfg.reciter;
			var groups = {};
			st.reads.forEach( function ( r ) {
				var g = r.r ? 'synced' : 'audioOnly';
				if ( ! groups[ g ] ) {
					groups[ g ] = el( 'optgroup', '', { label: T[ g ] } );
				}
				groups[ g ].appendChild( new Option( r.n + ( r.m ? ' — ' + r.m : '' ), r.k ) );
				if ( r.k === want ) {
					st.read = r;
				}
			} );
			[ 'synced', 'audioOnly' ].forEach( function ( g ) {
				if ( groups[ g ] ) {
					readSel.appendChild( groups[ g ] );
				}
			} );
			readLabel.hidden = st.reads.length < 2;
			if ( cfg.lock ) {
				surahLabel.hidden = true;
				autoLabel.hidden = true;
			}
			st.read = st.read || st.reads.filter( function ( r ) {
				return r.k === cfg.reciter;
			} )[ 0 ] || st.reads[ 0 ];
			if ( ! st.read ) {
				throw new Error( 'reciters' );
			}
			readSel.value = st.read.k;
			lastWidth = root.clientWidth >= 760;
			textMode();
			open( false );
			track( 'open' );
		} ).catch( function () {
			nowTitle.textContent = '';
			setNote( T.error );
		} );
	}

	function init() {
		Array.prototype.forEach.call( document.querySelectorAll( '[data-tajweed-mushaf]:not(.is-ready)' ), function ( node ) {
			if ( window.FontFace && document.fonts && window.fetch ) {
				Reader( node );
			}
		} );
	}
	if ( 'loading' === document.readyState ) {
		document.addEventListener( 'DOMContentLoaded', init );
	} else {
		init();
	}
	window.TajweedMushafReader = { init: init };
}() );
