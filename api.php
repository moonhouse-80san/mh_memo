<?php
/**
 * MH 관리자 메모판 (mh_memo) — API 엔드포인트 v1.0.0
 *
 * 위치: ./addons/mh_memo/api.php   (웹 주소: <사이트>/addons/mh_memo/api.php)
 *
 * mh_viewer 스킨의 memo.php 가 하던 일을 그대로 옮긴 것으로, 요청 형식과 응답도 같다.
 *   GET  ?srl=문서번호                  : 그 글의 메모  { ok, srl, updated, items:[{id,loc,t,edit,at,del}], can_undo, undo_at }
 *   POST (JSON 본문) { srl, items:[...] } : 검증·저장 후 저장된 items 반환
 *   POST { action:"check", srl, items:[{id,t,edit}] }   : 본문에서 원문이 몇 곳·몇째 줄에 있는지 (본문은 바꾸지 않음)
 *   POST { action:"apply", srl, items:[...], allow_all, sha1 } : 본문 반영(백업·되돌리기 스냅샷 남김)
 *   POST { action:"undo", srl [, sha1] }                 : 직전 수정 스냅샷으로 되돌리기
 *   POST { action:"restore", srl, name [, sha1] }        : 백업 하나의 본문으로 되돌리기
 *   POST { action:"backups" | "backup_delete" | "backup_clear" | "backup_prune" | "backup_purge", ... }
 *   POST { action:"notes_get", srl }                     : 게시판 공통 노트
 *   POST { action:"notes_save", srl, notes:[...], next_no? } : 노트 저장(삭제 뒤 1번부터 재번호 부여)
 *
 * 권한(v1.0.0): 애드온 설정의 allow_roles(admin/board_admin/author)와 대상 게시판(mid_list·xe_run_method)을
 * 서버 쪽에서 실제로 읽어 강제 검사한다. 해당 역할이 아니면 401/403.
 *   - admin       : 최고관리자 — 모든 기능(게시판 공통 노트·backup_purge 포함)
 *   - board_admin : 그 글이 있는 게시판(module_srl)의 관리자 — 그 글의 메모·반영·되돌리기·백업 + 게시판 공통 노트
 *                   (backup_purge 는 최고관리자 전용)
 *   - author      : 글 작성자 본인 — 본인 글의 메모·반영·되돌리기·본인 글 백업만
 *                   (게시판 공통 노트 notes_get/notes_save 와 backup_purge 는 403)
 * POST 는 라이믹스 CSRF 토큰(X-CSRF-Token 헤더)을 확인한다.
 * 저장 폴더는 mh_viewer 와 같은 files/vrs_memo/ (해시 파일 이름·잠금·.htaccess 차단 동일).
 */

require dirname(__DIR__, 2) . '/common/autoload.php';
Context::init();
require __DIR__ . '/lib.php';

header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store, no-cache, must-revalidate');
header('X-Content-Type-Options: nosniff');

function mhm_memo_json($data, $code = 200)
{
	http_response_code($code);
	echo json_encode($data, JSON_UNESCAPED_UNICODE);
	exit;
}

$logged_info = Context::get('logged_info');
if (!$logged_info || empty($logged_info->member_srl))
{
	mhm_memo_json(array('ok' => false, 'message' => '로그인이 필요합니다.'), 401);
}

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
if ($method !== 'GET' && $method !== 'POST')
{
	mhm_memo_json(array('ok' => false, 'message' => 'GET 또는 POST 요청만 받습니다.'), 405);
}

$input = null;
$action = 'save';
if ($method === 'POST')
{
	if (!Rhymix\Framework\Security::checkCSRF())
	{
		mhm_memo_json(array('ok' => false, 'message' => '요청을 확인할 수 없습니다.'), 403);
	}
	$body = file_get_contents('php://input');
	$input = json_decode($body, true);
	if (!is_array($input))
	{
		$input = $_POST;
	}
	if (isset($input['action']) && is_string($input['action']) && $input['action'] !== '')
	{
		$action = $input['action'];
	}
	if (!in_array($action, array('save', 'check', 'apply', 'undo', 'restore', 'backups', 'backup_delete', 'backup_clear', 'backup_prune', 'backup_purge', 'notes_get', 'notes_save'), true))
	{
		mhm_memo_json(array('ok' => false, 'message' => '알 수 없는 요청입니다.'), 400);
	}
	$srl = (int)($input['srl'] ?? 0);
}
else
{
	$srl = (int)($_GET['srl'] ?? 0);
}

if ($srl <= 0)
{
	mhm_memo_json(array('ok' => false, 'message' => '문서번호가 없습니다.'), 400);
}

/* 글 존재 확인 */
$oDocument = DocumentModel::getDocument($srl, false, false, false);
if (!$oDocument->isExists())
{
	mhm_memo_json(array('ok' => false, 'message' => '글을 찾을 수 없습니다.'), 404);
}

/* 글이 있는 게시판 정보 */
$module_info = null;
$doc_module_srl = (int)$oDocument->get('module_srl');
if ($doc_module_srl > 0)
{
	$module_info = ModuleModel::getModuleInfoByModuleSrl($doc_module_srl);
	if (!is_object($module_info) || empty($module_info->module_srl))
	{
		$module_info = null;
	}
}

/* 애드온 설정의 대상 게시판(mid_list·xe_run_method)이 이 게시판을 포함하는지 */
$doc_mid = ($module_info && isset($module_info->mid)) ? (string)$module_info->mid : '';
if (!mhm_target_allowed($doc_mid))
{
	mhm_memo_json(array('ok' => false, 'message' => '이 애드온이 작동하도록 설정된 게시판이 아닙니다.'), 403);
}

/* 권한: 애드온 설정 allow_roles 의 admin / board_admin / author 중 해당하는 역할만.
   최고관리자는 admin 역할로만 판단하고(게시판 관리자 권한이 함께 true 로 나와도 board_admin 으로 세지 않는다),
   board_admin 은 그 글이 있는 게시판의 관리자, author 는 글 작성자 본인일 때다. */
$is_admin = (!empty($logged_info->is_admin) && $logged_info->is_admin === 'Y');
$is_board_admin = false;
if (!$is_admin && $module_info)
{
	$grant = ModuleModel::getGrant($module_info, $logged_info);
	$is_board_admin = !empty($grant->manager);
}
if (!$module_info && !$is_admin)
{
	mhm_memo_json(array('ok' => false, 'message' => '게시판 정보를 찾을 수 없습니다.'), 404);
}
$is_author = mhm_is_author($oDocument, $logged_info);
$roles = mhm_roles();
if (!mhm_role_allowed($roles, $is_admin, $is_board_admin, $is_author))
{
	mhm_memo_json(array('ok' => false, 'message' => '메모판을 쓸 수 있는 권한이 없습니다.'), 403);
}
/* 게시판 공통 노트는 최고관리자(admin) 또는 게시판 관리자(board_admin)만 — 글 작성자(author)는 못 쓴다 */
$can_notes = mhm_role_can_notes($roles, $is_admin, $is_board_admin);
/* 모든 글의 백업 정리는 최고관리자(admin)만 */
$can_purge = mhm_role_can_purge($roles, $is_admin);

$dir = mhm_memo_dir();
$file = $dir . '/' . mhm_hash_name('memo', $srl) . '.json';
if (!is_file($file) && is_file($dir . '/' . $srl . '.json'))
{
	/* v0.3.0 이전 이름(<문서번호>.json)을 추측할 수 없는 이름으로 옮긴다 */
	@rename($dir . '/' . $srl . '.json', $file);
}

/* ---------------------------------------------------- 게시판 공통 노트 (v1.1.2) */
if ($method === 'POST' && ($action === 'notes_get' || $action === 'notes_save'))
{
	if (!$can_notes)
	{
		mhm_memo_json(array('ok' => false, 'message' => '게시판 공통 노트는 최고관리자 또는 게시판 관리자만 쓸 수 있습니다.'), 403);
	}
	/* 클라이언트가 보낸 module_srl 은 믿지 않는다 — srl 로 조회한 문서의 실제 게시판 번호를 쓴다 */
	$notes_module_srl = (int)$oDocument->get('module_srl');
	if ($notes_module_srl <= 0)
	{
		mhm_memo_json(array('ok' => false, 'message' => '게시판 정보를 찾을 수 없습니다.'), 404);
	}
	$notes_file = mhm_notes_file($notes_module_srl);
	if ($action === 'notes_save')
	{
		/* 잠금 파일을 같은 폴더에 만들 수 있게 먼저 폴더를 준비한다 */
		$notes_dir = mhm_memo_dir();
		if (!is_dir($notes_dir) && !@mkdir($notes_dir, 0755, true) && !is_dir($notes_dir))
		{
			mhm_memo_json(array('ok' => false, 'message' => '저장 폴더를 만들지 못했습니다.'), 500);
		}
		mhm_memo_ensure_deny($notes_dir);
	}

	if ($action === 'notes_get')
	{
		$state = mhm_with_lock($notes_file, function () use ($notes_module_srl) {
			return mhm_notes_read($notes_module_srl);
		});
		mhm_memo_json(array(
			'ok' => true,
			'srl' => $srl,
			'module_srl' => $notes_module_srl,
			'updated' => $state['updated'],
			'next_no' => $state['next_no'],
			'notes' => $state['notes'],
		));
	}

	$notes_in = (isset($input['notes']) && is_array($input['notes'])) ? $input['notes'] : null;
	if ($notes_in === null)
	{
		mhm_memo_json(array('ok' => false, 'message' => '노트 항목이 올바르지 않습니다.'), 400);
	}
	if (count($notes_in) > MHM_NOTES_MAX_ITEMS)
	{
		mhm_memo_json(array('ok' => false, 'message' => '노트는 최대 ' . MHM_NOTES_MAX_ITEMS . '개까지 저장할 수 있습니다.'), 400);
	}
	$saved = mhm_with_lock($notes_file, function () use ($notes_module_srl, $notes_in) {
		$cur = mhm_notes_read($notes_module_srl);
		$clean_next = 0;
		$notes = mhm_notes_clean($notes_in, 1, $clean_next);
		$now = time();
		if (!mhm_notes_write($notes_module_srl, $notes, $clean_next, $now))
		{
			return null;
		}
		return array('notes' => $notes, 'next_no' => $clean_next, 'updated' => $now);
	});
	if ($saved === null)
	{
		mhm_memo_json(array('ok' => false, 'message' => '저장하지 못했습니다.'), 500);
	}
	mhm_memo_json(array(
		'ok' => true,
		'srl' => $srl,
		'module_srl' => $notes_module_srl,
		'updated' => $saved['updated'],
		'next_no' => $saved['next_no'],
		'notes' => $saved['notes'],
	));
}

/* ---------------------------------------------------- 백업 파일 관리 */
if ($method === 'POST' && strpos($action, 'backup') === 0)
{
	$deleted = 0;
	$bytes = 0;
	if ($action === 'backup_delete')
	{
		$name = $input['name'] ?? '';
		if (!mhm_memo_backup_name_ok($srl, $name))
		{
			mhm_memo_json(array('ok' => false, 'message' => '백업 이름이 올바르지 않습니다.'), 400);
		}
		$path = mhm_memo_backup_dir() . '/' . $name;
		$bytes = (int)@filesize($path);
		$deleted = (is_file($path) && @unlink($path)) ? 1 : 0;
	}
	elseif ($action === 'backup_clear')
	{
		$deleted = mhm_memo_backup_prune($srl, 0);
	}
	elseif ($action === 'backup_prune')
	{
		$keep = isset($input['keep']) ? (int)$input['keep'] : 5;
		$deleted = mhm_memo_backup_prune($srl, max(0, min(100, $keep)));
	}
	elseif ($action === 'backup_purge')
	{
		if (!$can_purge)
		{
			mhm_memo_json(array('ok' => false, 'message' => '모든 글의 백업 정리는 최고관리자만 할 수 있습니다.'), 403);
		}
		$days = isset($input['days']) ? (int)$input['days'] : 30;
		list($deleted, $bytes) = mhm_memo_backup_purge(max(0, min(3650, $days)));
	}
	$list = mhm_memo_backup_list($srl);
	$total = 0;
	foreach ($list as $b)
	{
		$total += $b['size'];
	}
	mhm_memo_json(array('ok' => true, 'srl' => $srl, 'deleted' => $deleted, 'freed' => $bytes, 'items' => $list, 'total_size' => $total));
}

/* ---------------------------------------------------- 직전 수정 되돌리기(undo)·백업 복원(restore) (v1.1.1) */
if ($method === 'POST' && ($action === 'undo' || $action === 'restore'))
{
	$prev_file = mhm_memo_prev_file($srl);
	$restore_content = '';
	$source = '';
	if ($action === 'undo')
	{
		if (!is_file($prev_file))
		{
			mhm_memo_json(array('ok' => false, 'message' => '되돌릴 수정이 없습니다.'), 400);
		}
		$restore_content = @file_get_contents($prev_file);
		if ($restore_content === false)
		{
			mhm_memo_json(array('ok' => false, 'message' => '되돌릴 본문을 읽지 못했습니다.'), 500);
		}
		$source = 'prev';
	}
	else
	{
		$name = (isset($input['name']) && is_string($input['name'])) ? $input['name'] : '';
		if (!mhm_memo_backup_name_ok($srl, $name))
		{
			mhm_memo_json(array('ok' => false, 'message' => '백업 이름이 올바르지 않습니다.'), 400);
		}
		$bpath = mhm_memo_backup_dir() . '/' . $name;
		if (!is_file($bpath))
		{
			mhm_memo_json(array('ok' => false, 'message' => '백업 파일을 찾을 수 없습니다.'), 404);
		}
		$restore_content = @file_get_contents($bpath);
		if ($restore_content === false)
		{
			mhm_memo_json(array('ok' => false, 'message' => '백업 본문을 읽지 못했습니다.'), 500);
		}
		$source = $name;
	}
	$orig = (string)$oDocument->get('content');
	$client_sha = (isset($input['sha1']) && is_string($input['sha1'])) ? $input['sha1'] : '';
	if ($client_sha !== '' && !hash_equals(sha1($orig), $client_sha))
	{
		mhm_memo_json(array('ok' => false, 'message' => '그 사이 게시글 본문이 바뀌었습니다. 새로고침한 뒤 다시 시도해 주세요.'), 409);
	}
	if ($restore_content === $orig)
	{
		if ($action === 'undo') @unlink($prev_file);
		mhm_memo_json(array('ok' => true, 'srl' => $srl, 'changed' => 0, 'message' => '이미 그 상태입니다. 되돌릴 수정이 없어졌습니다.', 'backup' => '', 'can_undo' => false));
	}
	/* 지금 본문을 먼저 백업에 남긴다 — 되돌리기 자체를 다시 되돌릴 수 있게 */
	$backup = mhm_memo_write_backup($srl, $orig);
	if ($backup === '')
	{
		mhm_memo_json(array('ok' => false, 'message' => '지금 본문을 백업하지 못해 되돌리지 않았습니다.'), 500);
	}
	$oDB = DB::getInstance();
	try
	{
		$oDB->begin();
		$oDB->query('UPDATE documents SET content = ?, last_update = ? WHERE document_srl = ?', $restore_content, date('YmdHis'), $srl);
		$oDB->commit();
	}
	catch (\Throwable $e)
	{
		try { $oDB->rollback(); } catch (\Throwable $e2) {}
		mhm_memo_json(array('ok' => false, 'message' => '게시글을 저장하지 못했습니다. ' . $e->getMessage()), 500);
	}
	try { getController('document')->clearDocumentCache($srl); } catch (\Throwable $e) {}
	$verified = false;
	try
	{
		$oCheck = DocumentModel::getDocument($srl, false, false, false);
		$verified = ((string)$oCheck->get('content') === $restore_content);
	}
	catch (\Throwable $e) {}
	if (!$verified)
	{
		mhm_memo_json(array('ok' => false, 'message' => '되돌린 결과를 확인하지 못했습니다. 백업: ' . $backup), 500);
	}
	/* 되돌린 뒤에는 직전 스냅샷을 다시 쓰지 않는다(더 되돌리면 백업 목록의 [복원]을 쓴다) */
	@unlink($prev_file);
	mhm_memo_json(array(
		'ok' => true,
		'srl' => $srl,
		'changed' => 1,
		'source' => $source,
		'backup' => $backup,
		'sha1_before' => sha1($orig),
		'sha1_after' => sha1($restore_content),
		'pruned' => mhm_memo_backup_prune($srl, 30),
		'can_undo' => false,
	));
}

/* ---------------------------------------------------- 게시글에 반영: 건수 확인 (check) */
if ($method === 'POST' && $action === 'check')
{
	$items_in = (isset($input['items']) && is_array($input['items'])) ? $input['items'] : null;
	if ($items_in === null)
	{
		mhm_memo_json(array('ok' => false, 'message' => '메모 항목이 올바르지 않습니다.'), 400);
	}
	if (count($items_in) > MHM_MEMO_MAX_ITEMS)
	{
		mhm_memo_json(array('ok' => false, 'message' => '메모는 최대 ' . MHM_MEMO_MAX_ITEMS . '개까지입니다.'), 400);
	}
	$content = (string)$oDocument->get('content');
	$results = array();
	/* v1.1.1: 빈 수정글(삭제) 허용·줄 번호 계산은 mhm_memo_check_items 로 옮겼다 */
	mhm_memo_check_items($content, $items_in, $results);
	mhm_memo_json(array('ok' => true, 'srl' => $srl, 'results' => $results, 'sha1' => sha1($content)));
}

/* ---------------------------------------------------- 게시글에 반영: 본문 저장 (apply) */
if ($method === 'POST' && $action === 'apply')
{
	$items_in = (isset($input['items']) && is_array($input['items'])) ? $input['items'] : null;
	if ($items_in === null)
	{
		mhm_memo_json(array('ok' => false, 'message' => '메모 항목이 올바르지 않습니다.'), 400);
	}
	if (count($items_in) > MHM_MEMO_MAX_ITEMS)
	{
		mhm_memo_json(array('ok' => false, 'message' => '메모는 최대 ' . MHM_MEMO_MAX_ITEMS . '개까지입니다.'), 400);
	}
	$allow_all = !empty($input['allow_all']);
	$orig = (string)$oDocument->get('content');
	/* check 때 본 본문과 지금 본문이 다르면(그 사이 누가 고쳤으면) 덮어쓰지 않고 멈춘다 */
	$client_sha = (isset($input['sha1']) && is_string($input['sha1'])) ? $input['sha1'] : '';
	if ($client_sha !== '' && !hash_equals(sha1($orig), $client_sha))
	{
		mhm_memo_json(array('ok' => false, 'message' => '확인한 뒤에 게시글 본문이 바뀌었습니다. 다시 [게시글에 반영]을 눌러 확인해 주세요.'), 409);
	}
	$content = $orig;
	$results = array();
	$changed = 0;
	/* v1.1.1: 빈 수정글(삭제)·한 곳만(only_line/only_index) 규칙은 mhm_memo_apply_items 에 있다 */
	mhm_memo_apply_items($content, $items_in, $allow_all, $results, $changed);

	if ($changed === 0 || $content === $orig)
	{
		mhm_memo_json(array('ok' => true, 'srl' => $srl, 'changed' => 0, 'results' => $results, 'backup' => ''));
	}

	/* 실제로 바뀔 때만 원본을 백업한다 */
	$backup = mhm_memo_write_backup($srl, $orig);
	if ($backup === '')
	{
		mhm_memo_json(array('ok' => false, 'message' => '원본 백업을 만들지 못해 게시글을 바꾸지 않았습니다.'), 500);
	}
	/* v1.1.1: [직전 수정 되돌리기] 가 쓸 직전 스냅샷 — 이번에 고치기 직전 본문 그대로 */
	if (!mhm_memo_write_prev($srl, $orig))
	{
		mhm_memo_json(array('ok' => false, 'message' => '되돌리기 스냅샷을 만들지 못해 게시글을 바꾸지 않았습니다.'), 500);
	}

	/* documents 테이블의 content(와 last_update)만 바꾼다.
	   제목·분류·상태(비공개)·확장변수·태그·등록일·조회수·댓글 수 등 다른 열은 건드리지 않는다. */
	$oDB = DB::getInstance();
	try
	{
		$oDB->begin();
		$oDB->query('UPDATE documents SET content = ?, last_update = ? WHERE document_srl = ?', $content, date('YmdHis'), $srl);
		$oDB->commit();
	}
	catch (\Throwable $e)
	{
		try { $oDB->rollback(); } catch (\Throwable $e2) {}
		mhm_memo_json(array('ok' => false, 'message' => '게시글을 저장하지 못했습니다. ' . $e->getMessage()), 500);
	}

	/* 문서 캐시를 지워 바로 새로고침해도 바뀐 내용이 보이게 */
	try { getController('document')->clearDocumentCache($srl); } catch (\Throwable $e) {}

	/* 저장 결과를 DB에서 다시 읽어 확인한다 */
	$verified = false;
	try
	{
		$oCheck = DocumentModel::getDocument($srl, false, false, false);
		$verified = ((string)$oCheck->get('content') === $content);
	}
	catch (\Throwable $e) {}
	if (!$verified)
	{
		mhm_memo_json(array('ok' => false, 'message' => '게시글 저장 결과를 확인하지 못했습니다. 백업: ' . $backup), 500);
	}

	mhm_memo_json(array(
		'ok' => true,
		'srl' => $srl,
		'changed' => $changed,
		'results' => $results,
		'backup' => $backup,
		'sha1_before' => sha1($orig),
		'sha1_after' => sha1($content),
		'pruned' => mhm_memo_backup_prune($srl, 30),
	));
}

/* ------------------------------------------------------------------ 저장 */
if ($method === 'POST')
{
	$items_in = isset($input['items']) ? $input['items'] : null;
	if (!is_array($items_in))
	{
		mhm_memo_json(array('ok' => false, 'message' => '메모 항목이 올바르지 않습니다.'), 400);
	}
	if (count($items_in) > MHM_MEMO_MAX_ITEMS)
	{
		mhm_memo_json(array('ok' => false, 'message' => '메모는 최대 ' . MHM_MEMO_MAX_ITEMS . '개까지 저장할 수 있습니다.'), 400);
	}

	$items = mhm_memo_clean_items($items_in);
	$now = time();
	$data = array('srl' => $srl, 'updated' => $now, 'items' => $items);

	if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir))
	{
		mhm_memo_json(array('ok' => false, 'message' => '저장 폴더를 만들지 못했습니다.'), 500);
	}
	/* 외부에서 곧바로 읽지 못하게 한다 (한 번만 만든다) */
	$ht = $dir . '/.htaccess';
	if (!is_file($ht))
	{
		@file_put_contents($ht, "<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nOrder allow,deny\nDeny from all\n</IfModule>\n");
		@chmod($ht, 0644);
	}

	$tmp = $file . '.' . getmypid() . '.tmp';
	$written = @file_put_contents($tmp, json_encode($data, JSON_UNESCAPED_UNICODE));
	if ($written === false)
	{
		mhm_memo_json(array('ok' => false, 'message' => '저장하지 못했습니다.'), 500);
	}
	@chmod($tmp, 0644);
	if (!@rename($tmp, $file))
	{
		@unlink($tmp);
		mhm_memo_json(array('ok' => false, 'message' => '저장하지 못했습니다.'), 500);
	}

	mhm_memo_json(array(
		'ok' => true,
		'srl' => $srl,
		'updated' => $now,
		'items' => $items,
	));
}

/* ------------------------------------------------------------------ 읽기 */
$updated = 0;
$items = array();
if (is_file($file))
{
	$raw = @file_get_contents($file);
	if ($raw !== false && $raw !== '')
	{
		$saved = json_decode($raw, true);
		if (is_array($saved))
		{
			$updated = (int)($saved['updated'] ?? 0);
			if (isset($saved['items']) && is_array($saved['items']))
			{
				$items = mhm_memo_clean_items($saved['items']);
			}
		}
	}
}

$prev_file = mhm_memo_prev_file($srl);
mhm_memo_json(array(
	'ok' => true,
	'srl' => $srl,
	'updated' => $updated,
	'items' => $items,
	'can_undo' => is_file($prev_file),
	'undo_at' => is_file($prev_file) ? (int)@filemtime($prev_file) : 0,
));
