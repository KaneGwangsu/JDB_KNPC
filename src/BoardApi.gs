// 게시판 서버 함수. 읽기는 첫 화면 비밀번호 이상, '행정팀' 게시판은 열람용·관리자, 쓰기는 관리자만.
// 사진은 화면에서 줄여(큰 사진 1600px, 작은 사진 480px JPEG) base64로 보내고, 서버는 드라이브 폴더에 둔다.
// 사진 주소를 공개하지 않고 getBoardPhoto로 비밀번호를 확인한 뒤에만 내려보낸다.

var PHOTO_MAX_CHARS = { full: 2000000, thumb: 150000 };
var PHOTO_CACHE_SECONDS = 21600;
var PHOTO_CACHE_MAX = 95000;

// 게시판 탭이 비어 있으면 기본 게시판(전체 공지, 행정팀 공지)을 넣는다.
function boardRows_() {
  var rows = readTable_('게시판');
  if (rows.length) return rows;
  return withLock_(function () {
    var again = readTable_('게시판');
    if (again.length) return again;
    appendRows_('게시판', DEFAULT_BOARDS);
    return readTable_('게시판');
  });
}

function boardPost_(r) {
  return {
    글ID: r.글ID, 게시판ID: r.게시판ID, 제목: r.제목, 내용: r.내용,
    사진: parsePhotos(r.사진), 작성일시: r.작성일시, 고친일시: r.고친일시,
  };
}

function getBoardData(token) {
  requireMember_(token);
  var staff = isViewerToken_(token);
  var boards = boardsFor(boardRows_(), staff);
  var visible = {};
  boards.forEach(function (b) { visible[b.게시판ID] = true; });
  var posts = readTable_('게시글')
    .filter(function (r) { return visible[r.게시판ID]; })
    .sort(function (a, b) { return compareText_(b.작성일시, a.작성일시) || (b._row - a._row); })
    .map(boardPost_);
  return {
    boards: boards.map(function (b) { return { 게시판ID: b.게시판ID, 이름: b.이름, 보기: b.보기 }; }),
    posts: posts,
    canWrite: isAdminToken_(token),
  };
}

// 볼 수 있는 글에 붙은 사진만 내려보낸다. 작은 사진은 서버에 6시간 기억해 여럿이 동시에 열어도 빠르게.
function getBoardPhoto(token, photoId) {
  requireMember_(token);
  var id = String(photoId || '');
  var staff = isViewerToken_(token);
  var visible = {};
  boardsFor(readTable_('게시판'), staff).forEach(function (b) { visible[b.게시판ID] = true; });
  var owner = readTable_('게시글').find(function (r) {
    return visible[r.게시판ID] && parsePhotos(r.사진).some(function (p) { return p.full === id || p.thumb === id; });
  });
  if (!id || !owner) throw new Error('사진을 볼 수 없어요.');
  var key = 'photo:' + id;
  var cached = safeCacheGet_(key);
  if (cached) return cached;
  var photo = readPhoto_(id);
  var url = 'data:' + photo.mime + ';base64,' + photo.data;
  if (url.length <= PHOTO_CACHE_MAX) safeCachePut_(key, url, PHOTO_CACHE_SECONDS);
  return url;
}

function checkPhotoData_(text, max) {
  var data = String(text || '');
  if (!data || data.length > max || !/^[A-Za-z0-9+/=]+$/.test(data)) throw new Error('사진을 읽지 못했어요. 다른 사진으로 해 주세요.');
  return data;
}

// post = { 글ID(고칠 때), 게시판ID, 제목, 내용, keep: [{full, thumb}] 남길 사진, add: [{full, thumb}] 새 사진(base64) }
function saveBoardPost(token, post) {
  requireAdmin_(token);
  var p = post || {};
  var keepIds = (p.keep || []).map(function (k) { return String(k.full); });
  var add = p.add || [];
  var errors = validatePost({ 제목: p.제목, 내용: p.내용, photoCount: keepIds.length + add.length });
  if (errors.length) throw new Error(errors.join('\n'));
  if (!readTable_('게시판').some(function (b) { return b.게시판ID === p.게시판ID; })) throw new Error('없는 게시판이에요.');
  var added = [];
  add.forEach(function (a, i) {
    var full = checkPhotoData_(a.full, PHOTO_MAX_CHARS.full);
    var thumb = checkPhotoData_(a.thumb, PHOTO_MAX_CHARS.thumb);
    var name = nowStamp_().replace(/[^0-9]/g, '') + '-' + (i + 1);
    added.push({ full: savePhoto_(full, 'image/jpeg', name + '.jpg'), thumb: savePhoto_(thumb, 'image/jpeg', name + '-small.jpg') });
  });
  var removed = [];
  var result;
  try {
    result = withLock_(function () {
      var rows = readTable_('게시글');
      var now = nowStamp_();
      var title = String(p.제목).trim();
      var body = String(p.내용 || '').replace(/\r\n/g, '\n');
      if (!p.글ID) {
        var id = nextRowId(rows, '글ID', 'P');
        appendRows_('게시글', [{ 글ID: id, 게시판ID: p.게시판ID, 제목: title, 내용: body, 사진: photosText(added), 작성일시: now, 고친일시: '' }]);
        return { 글ID: id };
      }
      var row = rows.find(function (r) { return r.글ID === p.글ID; });
      if (!row) throw new Error('지워진 글이에요.');
      var old = parsePhotos(row.사진);
      var kept = old.filter(function (o) { return keepIds.indexOf(o.full) >= 0; });
      removed = old.filter(function (o) { return keepIds.indexOf(o.full) < 0; });
      updateRows_('게시글', [Object.assign({}, row, {
        게시판ID: p.게시판ID, 제목: title, 내용: body, 사진: photosText(kept.concat(added)), 고친일시: now,
      })]);
      return { 글ID: row.글ID };
    });
  } catch (e) {
    added.forEach(trashPhotos_);
    throw e;
  }
  removed.forEach(trashPhotos_);
  return result;
}

function trashPhotos_(p) {
  trashPhoto_(p.full);
  if (p.thumb !== p.full) trashPhoto_(p.thumb);
}

function deleteBoardPost(token, postId) {
  requireAdmin_(token);
  var photos = withLock_(function () {
    var row = readTable_('게시글').find(function (r) { return r.글ID === postId; });
    if (!row) return [];
    deleteRows_('게시글', [row._row]);
    return parsePhotos(row.사진);
  });
  photos.forEach(trashPhotos_);
  return { ok: true };
}

// board = { 게시판ID(고칠 때), 이름, 보기 }
function saveBoard(token, board) {
  requireAdmin_(token);
  var b = board || {};
  return withLock_(function () {
    var rows = readTable_('게시판');
    var others = rows.filter(function (r) { return r.게시판ID !== b.게시판ID; });
    var errors = validateBoard(b, others);
    if (errors.length) throw new Error(errors.join('\n'));
    var name = cleanName_(b.이름);
    if (!b.게시판ID) {
      var order = rows.reduce(function (max, r) { return Math.max(max, Number(r.순서) || 0); }, 0) + 1;
      var id = nextRowId(rows, '게시판ID', 'B');
      appendRows_('게시판', [{ 게시판ID: id, 이름: name, 보기: b.보기, 순서: String(order) }]);
      return { 게시판ID: id };
    }
    var row = rows.find(function (r) { return r.게시판ID === b.게시판ID; });
    if (!row) throw new Error('없는 게시판이에요.');
    updateRows_('게시판', [Object.assign({}, row, { 이름: name, 보기: b.보기 })]);
    return { 게시판ID: row.게시판ID };
  });
}

// 게시판과 그 안의 글을 모두 지운다.
function deleteBoard(token, boardId) {
  requireAdmin_(token);
  var photos = withLock_(function () {
    var board = readTable_('게시판').find(function (r) { return r.게시판ID === boardId; });
    if (!board) return [];
    var posts = readTable_('게시글').filter(function (r) { return r.게시판ID === boardId; });
    if (posts.length) deleteRows_('게시글', posts.map(function (r) { return r._row; }));
    deleteRows_('게시판', [board._row]);
    return posts.reduce(function (all, r) { return all.concat(parsePhotos(r.사진)); }, []);
  });
  photos.forEach(trashPhotos_);
  return { ok: true };
}

// 게시판 순서를 한 칸 앞(-1)이나 뒤(+1)로
function moveBoard(token, boardId, step) {
  requireAdmin_(token);
  return withLock_(function () {
    var rows = boardsFor(readTable_('게시판'), true);
    var at = rows.findIndex(function (r) { return r.게시판ID === boardId; });
    var to = at + (step < 0 ? -1 : 1);
    if (at < 0 || to < 0 || to >= rows.length) return { ok: false };
    var moved = rows.splice(at, 1)[0];
    rows.splice(to, 0, moved);
    updateRows_('게시판', rows.map(function (r, i) { return Object.assign({}, r, { 순서: String(i + 1) }); }));
    return { ok: true };
  });
}
