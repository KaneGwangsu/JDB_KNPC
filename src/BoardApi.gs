// 게시판 서버 함수. 첫 화면 비밀번호가 있으면 누구나 읽고 쓴다. 글은 쓴 휴대폰이나 관리자가 고치고, 지우기는 관리자만 한다.
// 글쓴 휴대폰은 화면이 만든 기기 번호(deviceKey)로 알아본다. 시트에는 번호 대신 서명(작성키)만 적는다.
// 사진은 화면에서 줄여(큰 사진 1600px, 작은 사진 480px JPEG) base64로 보내고, 서버는 드라이브 폴더에 둔다.
// 사진 주소를 공개하지 않고 getBoardPhotos로 비밀번호를 확인한 뒤에만 내려보낸다.
// 첨부 파일(PDF·워드·한글·HTML 등)도 같은 폴더에 두고 getBoardFile로 내려보낸다. 종류는 확장자로 서버가 정한다.
// HTML은 화면이 막아 둔 틀(sandbox iframe) 안에서만 미리 보여 준다.
//
// 빠르게: 글 목록은 서버에 10분 기억하고(쓰면 바로 지움), 작은 사진은 6시간 기억한다.
// 사진은 여러 장을 한 번에 받는다(서버를 부를 때마다 1~2초씩 걸리기 때문).

var PHOTO_MAX_CHARS = { full: 2000000, thumb: 150000 };
var BOARD_FILE_KINDS_TEXT = 'PDF, 워드, 한글(hwp·hwpx 등), 엑셀, 파워포인트, txt, HTML';
// 한 번에 올리는 첨부 파일 합계 (base64 글자). 구글 서버가 한 번에 받는 크기 안에 들게.
var FILE_UPLOAD_MAX_CHARS = 28000000;
var PHOTO_CACHE_SECONDS = 21600;
var PHOTO_CACHE_MAX = 95000;
var PHOTO_BATCH_MAX = 30;
var BOARD_CACHE_KEY = 'board.v1';
var BOARD_GEN_KEY = 'board.gen';
var BOARD_CACHE_SECONDS = 600;
var BOARD_UPGRADE_MESSAGE = "게시판을 쓰려면 구글 시트에서 '출석부 → 시트 처음 만들기'를 한 번 눌러 주세요.";

function boardGen_() {
  var gen = safeCacheGet_(BOARD_GEN_KEY);
  if (gen) return gen;
  gen = newToken_();
  safeCachePut_(BOARD_GEN_KEY, gen, PHOTO_CACHE_SECONDS);
  return gen;
}

function clearBoardCache_() {
  safeCachePut_(BOARD_GEN_KEY, newToken_(), PHOTO_CACHE_SECONDS);
}

// 글 줄들(읽기 전용). 기억이 있으면 시트를 읽지 않는다.
function boardRowsCached_() {
  var key = BOARD_CACHE_KEY + '.' + boardGen_();
  var cached = safeCacheGet_(key);
  if (cached) {
    try { return JSON.parse(cached); } catch (e) { /* 시트에서 다시 읽는다 */ }
  }
  var rows = readTable_('게시글');
  var json = JSON.stringify(rows);
  if (json.length <= PHOTO_CACHE_MAX) safeCachePut_(key, json, BOARD_CACHE_SECONDS);
  return rows;
}

// 기기 번호 → 시트에 적을 서명. 번호가 이상하면 ''.
function writerKey_(deviceKey) {
  var key = String(deviceKey || '');
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(key)) return '';
  return sign_('device|' + key, tokenSecret_(true));
}

function canEditPost_(row, writer, admin) {
  return admin || (!!writer && row.작성키 === writer);
}

function getBoardData(token, deviceKey) {
  requireMember_(token);
  var admin = isAdminToken_(token);
  var writer = writerKey_(deviceKey);
  var posts = boardRowsCached_()
    .slice()
    .sort(function (a, b) { return compareText_(b.작성일시, a.작성일시) || (b._row - a._row); })
    .map(function (r) {
      return {
        글ID: r.글ID, 구분: postKind(r), 작성자: r.작성자 || '', 제목: r.제목, 내용: r.내용,
        사진: parsePhotos(r.사진), 파일: parseFiles(r.파일), 작성일시: r.작성일시, 고친일시: r.고친일시,
        canEdit: canEditPost_(r, writer, admin),
      };
    });
  return { posts: posts, isAdmin: admin };
}

// ids의 사진을 한 번에 { id: data URL }로. 게시판 글에 붙은 사진만 내려보낸다.
function getBoardPhotos(token, ids) {
  requireMember_(token);
  var list = (ids || []).map(String).slice(0, PHOTO_BATCH_MAX);
  var known = {};
  boardRowsCached_().forEach(function (r) {
    parsePhotos(r.사진).forEach(function (p) { known[p.full] = true; known[p.thumb] = true; });
  });
  var out = {};
  list.forEach(function (id) {
    if (!known[id] || out[id]) return;
    var cached = safeCacheGet_('photo:' + id);
    if (cached) { out[id] = cached; return; }
    try {
      var photo = readPhoto_(id);
      var url = 'data:' + photo.mime + ';base64,' + photo.data;
      if (url.length <= PHOTO_CACHE_MAX) safeCachePut_('photo:' + id, url, PHOTO_CACHE_SECONDS);
      out[id] = url;
    } catch (e) { /* 지워진 사진은 빼고 보낸다 */ }
  });
  return out;
}

// 첨부 파일 하나 내려받기 → { name, mime, data(base64) }
function getBoardFile(token, fileId) {
  requireMember_(token);
  var id = String(fileId || '');
  var found = null;
  boardRowsCached_().some(function (r) {
    found = parseFiles(r.파일).find(function (f) { return f.id === id; }) || null;
    return !!found;
  });
  if (!id || !found) throw new Error('파일을 찾을 수 없어요. 지워졌을 수 있어요.');
  var file;
  try { file = readPhoto_(id); } catch (e) { throw new Error('파일을 찾을 수 없어요. 지워졌을 수 있어요.'); }
  var ext = boardFileType(found.name);
  return { name: found.name, mime: ext ? BOARD_FILE_TYPES[ext] : file.mime, data: file.data };
}

// 올릴 첨부 파일 확인 → [{ name, ext, data }]
function checkUploadFiles_(list) {
  var total = 0;
  return list.map(function (f) {
    var name = cleanName_(f && f.name).replace(/[\/:*?"<>|]/g, '_');
    var ext = boardFileType(name);
    if (!ext) throw new Error((name || '파일') + ': ' + BOARD_FILE_KINDS_TEXT + ' 파일만 올릴 수 있어요.');
    if (name.length > BOARD_LIMITS.fileName) throw new Error('파일 이름은 ' + BOARD_LIMITS.fileName + '자까지예요.');
    var data = String(f.data || '');
    if (!data || !/^[A-Za-z0-9+/=]+$/.test(data)) throw new Error(name + ': 파일을 읽지 못했어요.');
    var bytes = Math.floor(data.length * 3 / 4);
    if (bytes > BOARD_LIMITS.fileBytes) throw new Error(name + ': 파일 하나는 10MB까지예요.');
    total += data.length;
    if (total > FILE_UPLOAD_MAX_CHARS) throw new Error('한 번에 올리는 파일이 너무 커요. 합쳐서 20MB까지 올려 주세요.');
    return { name: name, ext: ext, data: data, size: bytes };
  });
}

function checkPhotoData_(text, max) {
  var data = String(text || '');
  if (!data || data.length > max || !/^[A-Za-z0-9+/=]+$/.test(data)) throw new Error('사진을 읽지 못했어요. 다른 사진으로 해 주세요.');
  return data;
}

function trashPhotos_(p) {
  trashPhoto_(p.full);
  if (p.thumb !== p.full) trashPhoto_(p.thumb);
}

// post = { 글ID(고칠 때), 구분, 작성자, 제목, 내용, keep: [{full, thumb}] 남길 사진, add: [{full, thumb}] 새 사진(base64),
//          keepFiles: [파일ID] 남길 파일, addFiles: [{ name, data(base64) }] 새 파일 }
function saveBoardPost(token, post, deviceKey) {
  requireMember_(token);
  var p = post || {};
  var keepIds = (p.keep || []).map(function (k) { return String(k.full); });
  var add = p.add || [];
  var keepFileIds = (p.keepFiles || []).map(String);
  var addFiles = p.addFiles || [];
  var errors = validatePost({
    구분: p.구분, 작성자: p.작성자, 제목: p.제목, 내용: p.내용,
    photoCount: keepIds.length + add.length, fileCount: keepFileIds.length + addFiles.length,
  });
  if (errors.length) throw new Error(errors.join('\n'));
  var uploads = checkUploadFiles_(addFiles);
  var header = readHeader_('게시글');
  if (['구분', '작성자', '파일', '작성키'].some(function (h) { return header.indexOf(h) < 0; })) throw new Error(BOARD_UPGRADE_MESSAGE);
  var writer = writerKey_(deviceKey);
  if (!writer) throw new Error('이 휴대폰을 알아보지 못했어요. 화면을 새로 고친 뒤 다시 해 주세요.');
  var admin = isAdminToken_(token);
  var added = [];
  var addedFiles = [];
  var removed = [];
  var removedFiles = [];
  var result;
  try {
    uploads.forEach(function (f) {
      addedFiles.push({ id: savePhoto_(f.data, BOARD_FILE_TYPES[f.ext], f.name), name: f.name, size: f.size });
    });
    add.forEach(function (a, i) {
      var full = checkPhotoData_(a.full, PHOTO_MAX_CHARS.full);
      var thumb = checkPhotoData_(a.thumb, PHOTO_MAX_CHARS.thumb);
      var name = nowStamp_().replace(/[^0-9]/g, '') + '-' + (i + 1);
      added.push({ full: savePhoto_(full, 'image/jpeg', name + '.jpg'), thumb: savePhoto_(thumb, 'image/jpeg', name + '-small.jpg') });
    });
    result = withLock_(function () {
      var rows = readTable_('게시글');
      var now = nowStamp_();
      var fields = {
        구분: p.구분, 작성자: cleanName_(p.작성자), 제목: String(p.제목).trim(),
        내용: String(p.내용 || '').replace(/\r\n/g, '\n'),
      };
      if (!p.글ID) {
        var id = nextRowId(rows, '글ID', 'P');
        appendRows_('게시글', [Object.assign({ 글ID: id, 사진: photosText(added), 파일: filesText(addedFiles), 작성일시: now, 고친일시: '', 작성키: writer }, fields)]);
        return { 글ID: id };
      }
      var row = rows.find(function (r) { return r.글ID === p.글ID; });
      if (!row) throw new Error('지워진 글이에요.');
      if (!canEditPost_(row, writer, admin)) throw new Error('글을 쓴 휴대폰이나 관리자만 고칠 수 있어요.');
      var old = parsePhotos(row.사진);
      var kept = old.filter(function (o) { return keepIds.indexOf(o.full) >= 0; });
      removed = old.filter(function (o) { return keepIds.indexOf(o.full) < 0; });
      var oldFiles = parseFiles(row.파일);
      var keptFiles = oldFiles.filter(function (f) { return keepFileIds.indexOf(f.id) >= 0; });
      removedFiles = oldFiles.filter(function (f) { return keepFileIds.indexOf(f.id) < 0; });
      updateRows_('게시글', [Object.assign({}, row, fields, {
        사진: photosText(kept.concat(added)), 파일: filesText(keptFiles.concat(addedFiles)), 고친일시: now,
      })]);
      return { 글ID: row.글ID };
    });
  } catch (e) {
    added.forEach(trashPhotos_);
    addedFiles.forEach(function (f) { trashPhoto_(f.id); });
    throw e;
  }
  clearBoardCache_();
  removed.forEach(trashPhotos_);
  removedFiles.forEach(function (f) { trashPhoto_(f.id); });
  return result;
}

// 글 지우기는 관리자만 (2026-11-30 사용자 결정). 사진·파일도 휴지통으로.
function deleteBoardPost(token, postId) {
  if (!isAdminToken_(token)) throw new Error('글은 관리자만 지울 수 있어요.');
  var gone = withLock_(function () {
    var row = readTable_('게시글').find(function (r) { return r.글ID === postId; });
    if (!row) return { photos: [], files: [] };
    deleteRows_('게시글', [row._row]);
    return { photos: parsePhotos(row.사진), files: parseFiles(row.파일) };
  });
  clearBoardCache_();
  gone.photos.forEach(trashPhotos_);
  gone.files.forEach(function (f) { trashPhoto_(f.id); });
  return { ok: true };
}
