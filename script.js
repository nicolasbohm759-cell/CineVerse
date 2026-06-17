/* ================================================
   CineVerse — script.js
   Full app: Search, API, Modal, Favorites, History
   API: TMDb (The Movie Database)
   ================================================ */

// ===== CONFIG =====
// Public TMDb API key — replace with your own from https://www.themoviedb.org/settings/api
const TMDB_KEY  = '4c6c8b91c88c87bc6b3e40f97e8a56d4';
const TMDB_BASE = 'https://api.themoviedb.org/3';
const IMG_BASE  = 'https://image.tmdb.org/t/p';
const YT_EMBED  = 'https://www.youtube.com/embed';

// ===== STATE =====
const state = {
  favorites:      JSON.parse(localStorage.getItem('cv_favorites') || '{}'),
  history:        JSON.parse(localStorage.getItem('cv_history')   || '[]'),
  genres:         [],
  searchQuery:    '',
  searchPage:     1,
  searchTotal:    0,
  sectionType:    '',
  sectionPage:    1,
  sectionTitle:   '',
  activeFilters:  { genre: '', year: '', rating: '', sort: 'popularity.desc' },
  debounceTimer:  null,
};

// ===== INIT =====
document.addEventListener('DOMContentLoaded', async () => {
  injectSkeletons();
  updateFavCount();
  await loadGenres();
  populateYears();
  loadHomeSection('popular',   'popularRow');
  loadHomeSection('top_rated', 'topRatedRow');
  loadHomeSection('upcoming',  'upcomingRow');

  // Navbar scroll effect
  window.addEventListener('scroll', () => {
    document.getElementById('navbar').classList.toggle('scrolled', window.scrollY > 40);
  });

  // Close search panels on outside click
  document.addEventListener('click', e => {
    if (!e.target.closest('.search-wrap')) closeSearchPanels();
  });

  // Show history on focus when empty
  document.getElementById('searchInput').addEventListener('focus', () => {
    const val = document.getElementById('searchInput').value.trim();
    if (!val && state.history.length) showHistoryPanel();
  });

  // Keyboard close modal
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeMovieModal();
  });
});

// ===== SKELETON INJECTION =====
function injectSkeletons() {
  ['popularSkeleton','topRatedSkeleton','upcomingSkeleton'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = buildRowSkeletons(7);
  });
}

function buildRowSkeletons(n) {
  return Array.from({length: n}, () =>
    '<div class="skeleton-card"><div class="skeleton-img"></div><div class="skeleton-line"></div><div class="skeleton-line short"></div></div>'
  ).join('');
}

function buildGridSkeletons(n) {
  return Array.from({length: n}, () =>
    '<div class="movie-card" style="pointer-events:none"><div class="movie-card-poster"><div class="skel-full"></div></div><div class="movie-card-info"><div class="skeleton-line" style="margin:0 0 6px"></div><div class="skeleton-line short" style="margin:0"></div></div></div>'
  ).join('');
}

// ===== API =====
async function apiFetch(path, params = {}) {
  const url = new URL(TMDB_BASE + path);
  url.searchParams.set('api_key', TMDB_KEY);
  url.searchParams.set('language', 'pt-BR');
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '' && v !== null) url.searchParams.set(k, String(v));
  }
  const r = await fetch(url.toString());
  if (!r.ok) throw new Error('API error ' + r.status);
  return r.json();
}

// ===== GENRES =====
async function loadGenres() {
  try {
    const data = await apiFetch('/genre/movie/list');
    state.genres = data.genres || [];
    const sel = document.getElementById('filterGenre');
    state.genres.forEach(g => {
      const o = document.createElement('option');
      o.value = g.id;
      o.textContent = g.name;
      sel.appendChild(o);
    });
  } catch(e) { console.warn('Genres load failed', e); }
}

function genreName(id) {
  const g = state.genres.find(x => x.id === id || x.id === parseInt(id));
  return g ? g.name : '';
}

function populateYears() {
  const sel = document.getElementById('filterYear');
  const cur = new Date().getFullYear();
  for (let y = cur + 1; y >= 1920; y--) {
    const o = document.createElement('option');
    o.value = y; o.textContent = y;
    sel.appendChild(o);
  }
}

// ===== HOME SECTIONS (horizontal rows) =====
async function loadHomeSection(type, containerId) {
  try {
    const data = await apiFetch('/movie/' + type, { page: 1 });
    const wrap = document.getElementById(containerId);
    if (!wrap) return;
    const inner = document.createElement('div');
    inner.className = 'movies-row-inner';
    (data.results || []).slice(0, 14).forEach(m => inner.appendChild(movieCard(m)));
    wrap.innerHTML = '';
    wrap.appendChild(inner);
  } catch(e) {
    console.error('Home section error', type, e);
  }
}

// ===== VIEWS =====
function showHome() {
  vis('homeView', true);
  vis('sectionView', false);
  vis('favoritesView', false);
  setActiveNav(0);
  window.history.pushState({view:'home'}, '', '#');
  window.scrollTo({top:0, behavior:'smooth'});
  state.sectionType = '';
}

function showSection(type) {
  const TITLES = {
    popular:   '🔥 Em Alta Agora',
    top_rated: '★ Melhores Avaliados',
    upcoming:  '🎬 Próximas Estreias',
  };
  state.sectionType  = type;
  state.sectionPage  = 1;
  state.sectionTitle = TITLES[type] || type;

  vis('homeView', false);
  vis('sectionView', true);
  vis('favoritesView', false);
  document.getElementById('sectionViewTitle').textContent = state.sectionTitle;

  const navMap = {popular:1, top_rated:2, upcoming:3};
  setActiveNav(navMap[type] ?? 0);
  window.history.pushState({view:'section', type}, '', '#' + type);
  window.scrollTo({top:0, behavior:'smooth'});

  loadFullSection(type);
}

async function loadFullSection(type) {
  const grid = document.getElementById('sectionGrid');
  grid.innerHTML = buildGridSkeletons(12);

  const params = { page: 1 };
  if (state.activeFilters.genre)  params.with_genres = state.activeFilters.genre;
  if (state.activeFilters.year)   params.primary_release_year = state.activeFilters.year;
  if (state.activeFilters.rating) params['vote_average.gte'] = state.activeFilters.rating;

  try {
    const data = await apiFetch('/movie/' + type, params);
    grid.innerHTML = '';
    (data.results || []).forEach(m => grid.appendChild(movieCard(m)));
    const btn = document.getElementById('sectionLoadMore');
    btn.style.display = (data.total_pages > 1) ? 'block' : 'none';
    state.sectionPage = 1;
  } catch(e) {
    grid.innerHTML = '<p style="color:var(--text-muted);padding:32px">Erro ao carregar. Verifique sua conexão.</p>';
  }
}

async function loadMoreSection() {
  state.sectionPage++;
  const grid = document.getElementById('sectionGrid');
  const tmp = document.createElement('div');
  tmp.style.display = 'contents';
  tmp.innerHTML = buildGridSkeletons(8);
  grid.appendChild(tmp);

  try {
    const data = await apiFetch('/movie/' + state.sectionType, {
      page: state.sectionPage,
      with_genres: state.activeFilters.genre,
    });
    tmp.remove();
    (data.results || []).forEach(m => grid.appendChild(movieCard(m)));
    if (state.sectionPage >= data.total_pages) {
      document.getElementById('sectionLoadMore').style.display = 'none';
    }
  } catch(e) { tmp.remove(); }
}

function showFavorites() {
  vis('homeView', false);
  vis('sectionView', false);
  vis('favoritesView', true);
  setActiveNav(4);
  window.history.pushState({view:'favorites'}, '', '#favorites');
  window.scrollTo({top:0, behavior:'smooth'});
  renderFavorites();
}

function renderFavorites() {
  const grid  = document.getElementById('favoritesGrid');
  const empty = document.getElementById('favEmptyState');
  const items = Object.values(state.favorites);
  if (!items.length) {
    grid.innerHTML = '';
    empty.style.display = 'flex';
    empty.style.flexDirection = 'column';
    empty.style.alignItems = 'center';
    return;
  }
  empty.style.display = 'none';
  grid.innerHTML = '';
  items.forEach(m => grid.appendChild(movieCard(m)));
}

// ===== SEARCH =====
function handleSearch(value) {
  const q = value.trim();
  document.getElementById('searchClear').classList.toggle('visible', q.length > 0);
  clearTimeout(state.debounceTimer);
  if (!q) {
    closeSearchPanels();
    if (state.history.length) showHistoryPanel();
    return;
  }
  state.debounceTimer = setTimeout(() => fetchAutocomplete(q), 300);
}

function handleSearchKey(e) {
  const panel = document.getElementById('autocompletePanel');
  const items = Array.from(panel.querySelectorAll('.autocomplete-item'));
  const selIdx = items.findIndex(i => i.classList.contains('selected'));

  if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (selIdx >= 0) items[selIdx].classList.remove('selected');
    const next = items[Math.min(selIdx + 1, items.length - 1)];
    next?.classList.add('selected');
    next?.scrollIntoView({block:'nearest'});
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (selIdx >= 0) items[selIdx].classList.remove('selected');
    const prev = items[Math.max(selIdx - 1, 0)];
    prev?.classList.add('selected');
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const sel = panel.querySelector('.autocomplete-item.selected');
    if (sel) {
      const id = parseInt(sel.dataset.id);
      const title = sel.dataset.title;
      openMovieModal(id);
      saveHistory(title);
      closeSearchPanels();
    } else {
      runFullSearch();
    }
  } else if (e.key === 'Escape') {
    closeSearchPanels();
  }
}

async function fetchAutocomplete(query) {
  try {
    const data = await apiFetch('/search/movie', { query, page: 1 });
    const results = (data.results || []).slice(0, 8);
    const panel = document.getElementById('autocompletePanel');
    document.getElementById('searchHistoryPanel').classList.remove('open');

    if (!results.length) { panel.classList.remove('open'); return; }

    panel.innerHTML = results.map(m => {
      const poster = m.poster_path
        ? '<img src="' + IMG_BASE + '/w92' + m.poster_path + '" alt="' + esc(m.title) + '" loading="lazy" />'
        : '<div class="ac-no-poster">🎬</div>';
      const year   = m.release_date ? m.release_date.slice(0,4) : '—';
      const rating = m.vote_average ? m.vote_average.toFixed(1) : '—';
      return '<div class="autocomplete-item" data-id="' + m.id + '" data-title="' + esc(m.title) + '" onclick="acSelect(' + m.id + ',\'' + esc(m.title) + '\')">'
        + poster
        + '<div class="autocomplete-item-info">'
        + '<div class="autocomplete-item-title">' + esc(m.title) + '</div>'
        + '<div class="autocomplete-item-meta">' + year + '</div>'
        + '</div>'
        + '<div class="autocomplete-item-rating">&#9733; ' + rating + '</div>'
        + '</div>';
    }).join('');

    panel.classList.add('open');
  } catch(e) {}
}

function acSelect(id, title) {
  openMovieModal(id);
  saveHistory(title);
  closeSearchPanels();
}

async function runFullSearch() {
  const query = document.getElementById('searchInput').value.trim();
  if (!query) return;
  saveHistory(query);
  closeSearchPanels();

  state.searchQuery = query;
  state.searchPage  = 1;

  const section = document.getElementById('searchResultsSection');
  section.style.display = 'block';
  section.scrollIntoView({behavior:'smooth', block:'start'});

  const grid = document.getElementById('searchResultsGrid');
  grid.innerHTML = buildGridSkeletons(12);

  try {
    const params = { query, page: 1 };
    if (state.activeFilters.genre) params.with_genres = state.activeFilters.genre;
    if (state.activeFilters.year)  params.primary_release_year = state.activeFilters.year;
    if (state.activeFilters.rating) params['vote_average.gte'] = state.activeFilters.rating;

    const data = await apiFetch('/search/movie', params);
    state.searchTotal = data.total_results || 0;
    document.getElementById('searchCount').textContent = state.searchTotal.toLocaleString('pt-BR') + ' resultados';
    grid.innerHTML = '';
    (data.results || []).forEach(m => grid.appendChild(movieCard(m)));
    document.getElementById('searchLoadMore').style.display = (data.total_pages > 1) ? 'block' : 'none';
  } catch(e) {
    grid.innerHTML = '<p style="color:var(--text-muted);padding:32px">Erro ao buscar. Tente novamente.</p>';
    showToast('Erro ao buscar filmes.', 'error');
  }
}

async function loadMoreSearch() {
  state.searchPage++;
  const grid = document.getElementById('searchResultsGrid');
  const tmp = document.createElement('div');
  tmp.style.display = 'contents';
  tmp.innerHTML = buildGridSkeletons(8);
  grid.appendChild(tmp);

  try {
    const data = await apiFetch('/search/movie', { query: state.searchQuery, page: state.searchPage });
    tmp.remove();
    (data.results || []).forEach(m => grid.appendChild(movieCard(m)));
    if (state.searchPage >= data.total_pages) {
      document.getElementById('searchLoadMore').style.display = 'none';
    }
  } catch(e) { tmp.remove(); }
}

function clearSearch() {
  const input = document.getElementById('searchInput');
  input.value = '';
  input.focus();
  document.getElementById('searchClear').classList.remove('visible');
  closeSearchPanels();
  document.getElementById('searchResultsSection').style.display = 'none';
  state.searchQuery = '';
}

function closeSearchPanels() {
  document.getElementById('autocompletePanel').classList.remove('open');
  document.getElementById('searchHistoryPanel').classList.remove('open');
}

// ===== SEARCH HISTORY =====
function saveHistory(q) {
  if (!q || state.history.includes(q)) return;
  state.history.unshift(q);
  if (state.history.length > 12) state.history.pop();
  localStorage.setItem('cv_history', JSON.stringify(state.history));
}

function showHistoryPanel() {
  if (!state.history.length) return;
  const panel = document.getElementById('searchHistoryPanel');
  panel.innerHTML = '<div class="history-header">Pesquisas recentes</div>'
    + '<div class="history-items">'
    + state.history.map(h => '<span class="history-tag" onclick="useHistory(\'' + esc(h) + '\')">' + esc(h) + '</span>').join('')
    + '</div>';
  document.getElementById('autocompletePanel').classList.remove('open');
  panel.classList.add('open');
}

function useHistory(q) {
  document.getElementById('searchInput').value = q;
  document.getElementById('searchClear').classList.add('visible');
  closeSearchPanels();
  state.searchQuery = q;
  runFullSearch();
}

// ===== FILTERS =====
function applyFilters() {
  state.activeFilters.genre  = document.getElementById('filterGenre').value;
  state.activeFilters.year   = document.getElementById('filterYear').value;
  state.activeFilters.rating = document.getElementById('filterRating').value;
  state.activeFilters.sort   = document.getElementById('filterSort').value;

  if (state.searchQuery) runFullSearch();
  else if (state.sectionType) loadFullSection(state.sectionType);
}

function resetFilters() {
  ['filterGenre','filterYear','filterRating'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('filterSort').value = 'popularity.desc';
  state.activeFilters = { genre: '', year: '', rating: '', sort: 'popularity.desc' };
}

// ===== MOVIE CARD =====
function movieCard(m) {
  const isFav  = !!state.favorites[m.id];
  const rating = m.vote_average ? m.vote_average.toFixed(1) : '—';
  const rcls   = ratingClass(m.vote_average);
  const year   = m.release_date ? m.release_date.slice(0,4) : '';
  const poster = m.poster_path ? IMG_BASE + '/w342' + m.poster_path : null;

  const card = document.createElement('div');
  card.className = 'movie-card fade-in';
  card.dataset.id = m.id;

  card.innerHTML =
    '<div class="movie-card-poster">'
    + (poster
        ? '<img src="' + poster + '" alt="' + esc(m.title) + '" loading="lazy" />'
        : '<div class="poster-fallback"><span class="poster-fallback-icon">🎬</span><span>' + esc(m.title) + '</span></div>')
    + '<div class="rating-badge ' + rcls + '">&#9733; ' + rating + '</div>'
    + '<div class="fav-indicator' + (isFav ? ' visible' : '') + '">&hearts;</div>'
    + '<div class="movie-card-overlay">'
    + '<div class="overlay-actions">'
    + '<button class="overlay-btn overlay-btn-primary">Ver detalhes</button>'
    + '<button class="overlay-btn overlay-btn-fav' + (isFav ? ' active' : '') + '" data-fav>' + (isFav ? '&hearts;' : '&#9825;') + '</button>'
    + '</div></div></div>'
    + '<div class="movie-card-info">'
    + '<div class="movie-card-title" title="' + esc(m.title) + '">' + esc(m.title) + '</div>'
    + '<div class="movie-card-meta"><span>' + year + '</span>'
    + (m.vote_count > 0 ? '<span>' + m.vote_count.toLocaleString('pt-BR') + ' votos</span>' : '')
    + '</div></div>';

  // Store movie data for favorites
  const movieData = {
    id: m.id, title: m.title,
    poster_path: m.poster_path,
    vote_average: m.vote_average,
    release_date: m.release_date,
    vote_count: m.vote_count,
  };

  card.querySelector('.overlay-btn-primary').addEventListener('click', e => {
    e.stopPropagation();
    openMovieModal(m.id);
  });

  card.querySelector('[data-fav]').addEventListener('click', e => {
    e.stopPropagation();
    toggleFav(m.id, movieData);
  });

  card.querySelector('.movie-card-poster').addEventListener('click', e => {
    if (!e.target.closest('.overlay-actions')) openMovieModal(m.id);
  });

  return card;
}

function ratingClass(r) {
  if (!r) return '';
  if (r >= 7.5) return 'good';
  if (r >= 6)   return 'ok';
  return 'poor';
}

// ===== MODAL =====
async function openMovieModal(movieId) {
  const overlay = document.getElementById('movieModal');
  const body    = document.getElementById('modalBody');

  overlay.classList.add('open');
  document.body.style.overflow = 'hidden';
  body.innerHTML = '<div class="modal-loading"><div class="modal-spinner"></div><p>Carregando...</p></div>';

  window.history.pushState({view:'movie', id:movieId}, '', '#movie/' + movieId);

  try {
    const [movie, credits, videos, similar] = await Promise.all([
      apiFetch('/movie/' + movieId),
      apiFetch('/movie/' + movieId + '/credits'),
      apiFetch('/movie/' + movieId + '/videos'),
      apiFetch('/movie/' + movieId + '/similar'),
    ]);

    if (movie.backdrop_path) setBackdrop(IMG_BASE + '/w1280' + movie.backdrop_path);

    const isFav    = !!state.favorites[movieId];
    const trailer  = (videos.results || []).find(v => v.type === 'Trailer' && v.site === 'YouTube')
                  || (videos.results || []).find(v => v.site === 'YouTube');
    const cast     = (credits.cast || []).slice(0, 12);
    const director = (credits.crew || []).find(c => c.job === 'Director');
    const writers  = (credits.crew || []).filter(c => ['Screenplay','Writer','Story'].includes(c.job)).slice(0,2);
    const genres   = (movie.genres || []).map(g => g.name).join(', ') || '—';
    const runtime  = movie.runtime ? Math.floor(movie.runtime/60) + 'h ' + (movie.runtime%60) + 'min' : '—';
    const revenue  = movie.revenue > 0 ? '$' + (movie.revenue/1e6).toFixed(1) + 'M' : '—';
    const budget   = movie.budget  > 0 ? '$' + (movie.budget/1e6).toFixed(1) + 'M'  : '—';
    const studios  = (movie.production_companies || []).slice(0,2).map(c => c.name).join(', ') || '—';
    const rating   = movie.vote_average ? movie.vote_average.toFixed(1) : '—';
    const simMovies= (similar.results || []).slice(0, 14);

    // Build modal HTML
    let html = '';

    // Backdrop banner
    if (movie.backdrop_path) {
      html += '<div class="modal-backdrop-banner"><img src="' + IMG_BASE + '/w1280' + movie.backdrop_path + '" alt="' + esc(movie.title) + '" loading="lazy" /></div>';
    } else {
      html += '<div style="height:60px"></div>';
    }

    html += '<div class="modal-body">';

    // Poster
    html += '<div class="modal-poster">';
    if (movie.poster_path) {
      html += '<img src="' + IMG_BASE + '/w500' + movie.poster_path + '" alt="' + esc(movie.title) + '" />';
    } else {
      html += '<div class="poster-fallback" style="height:100%"><span class="poster-fallback-icon">🎬</span></div>';
    }
    html += '</div>';

    // Info column
    html += '<div class="modal-info">';
    html += '<h2 class="modal-title">' + esc(movie.title) + '</h2>';
    if (movie.tagline) html += '<p class="modal-tagline">' + esc(movie.tagline) + '</p>';

    // Stats pills
    html += '<div class="modal-stats">';
    if (rating !== '—') html += '<span class="stat-pill gold">&#9733; ' + rating + ' / 10</span>';
    html += '<span class="stat-pill">&#128197; ' + (movie.release_date ? movie.release_date.slice(0,4) : '—') + '</span>';
    html += '<span class="stat-pill">&#9201; ' + runtime + '</span>';
    if (movie.original_language) html += '<span class="stat-pill">&#127760; ' + movie.original_language.toUpperCase() + '</span>';
    if (movie.vote_count) html += '<span class="stat-pill">&#128379; ' + movie.vote_count.toLocaleString('pt-BR') + ' votos</span>';
    html += '</div>';

    // Actions
    html += '<div class="modal-actions">';
    if (trailer) html += '<button class="modal-btn modal-btn-primary" onclick="scrollToTrailer()">&#9654; Assistir Trailer</button>';
    html += '<button class="modal-btn modal-btn-secondary' + (isFav ? ' favorited' : '') + '" id="modalFavBtn" data-movie-id="' + movieId + '">'
      + (isFav ? '&hearts; Favorito' : '&#9825; Favoritar') + '</button>';
    html += '</div>';

    // Overview
    html += '<p class="modal-overview-label">Sinopse</p>';
    html += '<p class="modal-overview">' + (esc(movie.overview) || 'Sinopse não disponível.') + '</p>';

    // Details grid
    html += '<div class="modal-details-grid">';
    html += detail('Gêneros', genres);
    html += detail('Diretor', director ? esc(director.name) : '—');
    if (writers.length) html += detail('Roteiro', writers.map(w => esc(w.name)).join(', '));
    html += detail('Bilheteria', revenue);
    html += detail('Orçamento', budget);
    html += detail('Produtora', studios);
    html += detail('País', (movie.production_countries||[])[0]?.name || '—');
    html += detail('Lançamento', fmtDate(movie.release_date));
    html += '</div>';

    // Cast
    if (cast.length) {
      html += '<div class="cast-section"><div class="cast-title">Elenco Principal</div><div class="cast-row">';
      cast.forEach(a => {
        const photo = a.profile_path
          ? IMG_BASE + '/w185' + a.profile_path
          : 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="64" height="64"%3E%3Crect width="64" height="64" fill="%2313131E"/%3E%3Ctext x="32" y="42" text-anchor="middle" font-size="26"%3E👤%3C/text%3E%3C/svg%3E';
        html += '<div class="cast-card"><img class="cast-photo" src="' + photo + '" alt="' + esc(a.name) + '" loading="lazy" /><div class="cast-name">' + esc(a.name) + '</div><div class="cast-char">' + esc(a.character||'') + '</div></div>';
      });
      html += '</div></div>';
    }

    // Trailer
    if (trailer) {
      html += '<div class="trailer-section" id="trailerSection"><div class="trailer-title">Trailer Oficial</div>'
        + '<div class="trailer-wrap"><iframe src="' + YT_EMBED + '/' + trailer.key + '?rel=0&modestbranding=1" title="Trailer" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe></div></div>';
    }

    // Similar
    if (simMovies.length) {
      html += '<div class="similar-section"><div class="similar-title">Filmes Parecidos</div><div class="similar-row">';
      simMovies.forEach(m => {
        const poster = m.poster_path
          ? IMG_BASE + '/w185' + m.poster_path
          : 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="100" height="150"%3E%3Crect width="100" height="150" fill="%2313131E"/%3E%3Ctext x="50" y="80" text-anchor="middle" font-size="28"%3E🎬%3C/text%3E%3C/svg%3E';
        html += '<div class="similar-card" onclick="openMovieModal(' + m.id + ')"><img src="' + poster + '" alt="' + esc(m.title) + '" loading="lazy" /><div class="similar-card-title">' + esc(m.title) + '</div></div>';
      });
      html += '</div></div>';
    }

    html += '</div></div>'; // close modal-info + modal-body

    body.innerHTML = html;

    // Store movie data on fav button
    const favBtn = document.getElementById('modalFavBtn');
    if (favBtn) {
      const mData = { id: movie.id, title: movie.title, poster_path: movie.poster_path, vote_average: movie.vote_average, release_date: movie.release_date, vote_count: movie.vote_count };
      favBtn.addEventListener('click', () => toggleFavModal(movieId, mData));
    }

  } catch(err) {
    console.error(err);
    body.innerHTML = '<div class="modal-loading"><p style="color:var(--text-muted)">Erro ao carregar o filme. Tente novamente.</p></div>';
  }
}

function detail(label, value) {
  return '<div><div class="detail-item-label">' + label + '</div><div class="detail-item-value">' + value + '</div></div>';
}

function closeMovieModal() {
  const overlay = document.getElementById('movieModal');
  if (!overlay.classList.contains('open')) return;
  overlay.classList.remove('open');
  document.body.style.overflow = '';
  clearBackdrop();
  const hash = window.location.hash;
  if (hash.startsWith('#movie/')) window.history.back();
}

function closeModal(e) {
  if (e.target === document.getElementById('movieModal')) closeMovieModal();
}

function scrollToTrailer() {
  const el = document.getElementById('trailerSection');
  if (el) el.scrollIntoView({behavior:'smooth', block:'start'});
}

// ===== FAVORITES =====
function toggleFav(id, data) {
  if (state.favorites[id]) {
    delete state.favorites[id];
    showToast('Removido dos favoritos');
  } else {
    state.favorites[id] = data;
    showToast('Adicionado aos favoritos ❤️', 'success');
  }
  localStorage.setItem('cv_favorites', JSON.stringify(state.favorites));
  updateFavCount();
  updateAllCardFav(id);
}

function toggleFavModal(id, data) {
  const isFav = !!state.favorites[id];
  if (isFav) {
    delete state.favorites[id];
  } else {
    state.favorites[id] = data;
  }
  localStorage.setItem('cv_favorites', JSON.stringify(state.favorites));
  updateFavCount();
  updateAllCardFav(id);

  const btn = document.getElementById('modalFavBtn');
  if (btn) {
    const nowFav = !!state.favorites[id];
    btn.innerHTML = nowFav ? '&hearts; Favorito' : '&#9825; Favoritar';
    btn.classList.toggle('favorited', nowFav);
  }
  showToast(state.favorites[id] ? 'Adicionado aos favoritos ❤️' : 'Removido dos favoritos',
            state.favorites[id] ? 'success' : 'default');
}

function updateFavCount() {
  const n = Object.keys(state.favorites).length;
  const el = document.getElementById('favCount');
  el.textContent = n;
  el.classList.toggle('visible', n > 0);
}

function updateAllCardFav(id) {
  document.querySelectorAll('.movie-card[data-id="' + id + '"]').forEach(card => {
    const isFav = !!state.favorites[id];
    const ind = card.querySelector('.fav-indicator');
    const btn = card.querySelector('[data-fav]');
    if (ind) ind.classList.toggle('visible', isFav);
    if (btn) { btn.classList.toggle('active', isFav); btn.innerHTML = isFav ? '&hearts;' : '&#9825;'; }
  });
}

// ===== BACKDROP =====
function setBackdrop(url) {
  const el = document.getElementById('dynamicBackdrop');
  el.style.backgroundImage = 'url(' + url + ')';
  el.classList.add('visible');
}
function clearBackdrop() {
  document.getElementById('dynamicBackdrop').classList.remove('visible');
}

// ===== NAV =====
function setActiveNav(idx) {
  document.querySelectorAll('.nav-btn').forEach((b, i) => b.classList.toggle('active', i === idx));
}

function toggleSearchBar() {
  document.querySelector('.hero').scrollIntoView({behavior:'smooth'});
  setTimeout(() => document.getElementById('searchInput').focus(), 500);
}

// ===== TOAST =====
function showToast(msg, type = 'default') {
  const wrap = document.getElementById('toastWrap');
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = msg;
  wrap.appendChild(t);
  setTimeout(() => { t.classList.add('hiding'); setTimeout(() => t.remove(), 220); }, 2800);
}

// ===== UTILS =====
function vis(id, show) {
  const el = document.getElementById(id);
  if (el) el.style.display = show ? 'block' : 'none';
}

function esc(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;')
    .replace(/'/g,'&#39;');
}

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', {day:'2-digit', month:'long', year:'numeric'});
}

// ===== POPSTATE =====
window.addEventListener('popstate', () => {
  const h = window.location.hash;
  const modal = document.getElementById('movieModal');
  if (modal.classList.contains('open') && !h.startsWith('#movie/')) {
    modal.classList.remove('open');
    document.body.style.overflow = '';
    clearBackdrop();
  }
  if (!h || h === '#') showHome();
  else if (h === '#popular')    showSection('popular');
  else if (h === '#top_rated')  showSection('top_rated');
  else if (h === '#upcoming')   showSection('upcoming');
  else if (h === '#favorites')  showFavorites();
});
