<?php
/**
 * MH 관리자 메모판 (mh_memo) 애드온 v1.0.0
 *
 * 위치: ./addons/mh_memo/mh_memo.addon.php
 *
 * 모든 게시판 스킨의 글 읽기 화면에서, 애드온 설정 allow_roles 로 허용된 역할
 * (admin 최고관리자 / board_admin 해당 게시판 관리자 / author 글 작성자 본인)에게만
 * 플로팅 [메모] 버튼·메모판 패널·드래그 담기 버튼을 띄운다.
 * 스킨 HTML 을 고치지 않고 js/memo.js 가 화면에 직접 주입한다.
 *
 * 동작 조건(하나라도 아니면 아무것도 출력하지 않고 끝낸다):
 *   - before_display_content 시점
 *   - GET 요청 · HTML 응답(관리자 화면·AJAX 제외)
 *   - 게시판(module === 'board') 의 글 읽기 화면(document_srl > 0, act 없음/dispBoardContent)
 *   - 애드온 설정의 대상 게시판(라이믹스 표준 모듈 선택 mid_list·xe_run_method)에 포함되는 게시판
 *   - allow_roles 로 허용된 역할(admin / board_admin / author)에 해당하는 로그인 사용자
 *     (기본값 admin + board_admin — 설정을 아직 저장하지 않아 값이 비어 있어도 같다)
 *   - skip_mh_viewer 가 Y(기본)일 때 현재 스킨이 mh_viewer 이면 건너뜀(이중 표시 방지)
 *
 * 자원: ./addons/mh_memo/css/memo.css, ./addons/mh_memo/js/memo.js
 * 설정: window.mhMemoConfig = { api, srl, moduleSrl, admin, canNotes, canPurge, btnPosition, autoDelete }
 *   라이믹스 자원 통합(combined JS)으로 인라인 설정이 JS 보다 늦게 실행되는 경우에도
 *   js/memo.js 가 DOMContentLoaded/init 시점에 window.mhMemoConfig 를 다시 읽는다.
 *   (인라인 설정이 JS 뒤에 오는 환경을 위해 window.mhMemoInit() 도 함께 부른다)
 *
 * 관리자 설정 화면(module=admin·act=dispAddonAdminSetup·selected_addon=mh_memo)에서만:
 *   admin_setup.php 로 '대상' 모듈 목록에서 게시판(board) 모듈만 남기는 CSS/JS 를 덧붙인다.
 *   라이믹스 코어 애드온 캐시는 Context::get('mid') 가 이 addon 의 mid_list 에 있을 때만
 *   이 파일을 실행하므로, 관리자 화면(mid 가 빈 값)에서도 실행되도록 저장된 mid_list 에
 *   빈 값 표식('')이 함께 들어 있다(admin_setup.php 참고 — 게시판 대상 판정에는 영향 없음).
 *   라이믹스 코어의 요청 필터가 설정 저장 POST 배열의 빈 문자열('')을 걸러 내므로, 설정 저장 요청
 *   (procAddonAdminSetupAddon)이 들어오면 before_module_init 에서 shutdown 복구를 예약해 저장이
 *   끝난 뒤 표식을 다시 넣고 캐시를 다시 만든다(admin_setup.php 참고; 대상이 빈 배열이면 '모든 페이지'라
 *   표식을 넣지 않는다).
 */

if (!defined('RX_VERSION') && !defined('__XE__'))
{
	exit();
}

if (!isset($called_position))
{
	return;
}

if ($called_position === 'before_module_init')
{
	/* 이 애드온 설정을 저장하는 POST(procAddonAdminSetupAddon)가 들어오면, 저장이 끝난 뒤
	 * mid_list 의 빈 값 표식('')을 다시 넣는 복구 작업을 예약한다(코어 요청 필터가 POST 배열의 '' 를 걷어 냄). */
	if (isset($_SERVER['REQUEST_METHOD']) && strtoupper((string)$_SERVER['REQUEST_METHOD']) === 'POST'
		&& class_exists('Context', false)
		&& (string)Context::get('act') === 'procAddonAdminSetupAddon'
		&& (string)Context::get('addon_name') === 'mh_memo')
	{
		require_once __DIR__ . '/admin_setup.php';
		try
		{
			mhm_admin_schedule_marker_repair();
		}
		catch (Throwable $e)
		{
			/* 복구 예약 실패는 저장을 막지 않는다 */
		}
	}
	return;
}

/* before_display_content 시점에서만 (모듈 실행이 끝나 문서·게시판 정보가 정해진 뒤) */
if ($called_position !== 'before_display_content')
{
	return;
}

/* GET 요청만 */
if (isset($_SERVER['REQUEST_METHOD']) && strtoupper((string)$_SERVER['REQUEST_METHOD']) !== 'GET')
{
	return;
}

/* HTML 응답만 (JSON·XML·리다이렉트·관리자 화면 제외) */
if (Context::getResponseMethod() !== 'HTML')
{
	return;
}

require_once __DIR__ . '/lib.php';

$mhm_module = (string)Context::get('module');
$mhm_act = (string)Context::get('act');

/* 이 애드온의 관리자 설정 화면 하나만: '대상' 목록에 게시판(board) 모듈만 표시 (admin_setup.php) */
if ($mhm_module === 'admin' && $mhm_act === 'dispAddonAdminSetup' && (string)Context::get('selected_addon') === 'mh_memo')
{
	require_once __DIR__ . '/admin_setup.php';
	mhm_admin_setup_filter();
	return;
}
if ($mhm_module === 'admin' || strpos($mhm_act, 'Admin') !== false)
{
	return;
}
if ($mhm_act !== '' && $mhm_act !== 'dispBoardContent')
{
	return;
}

/* 현재 게시판(모듈) 정보 */
$mhm_cur = Context::get('current_module_info');
if (!is_object($mhm_cur) || empty($mhm_cur->module))
{
	$mhm_mid = (string)Context::get('mid');
	$mhm_cur = ($mhm_mid !== '') ? ModuleModel::getModuleInfoByMid($mhm_mid) : null;
}
if (!is_object($mhm_cur) || !isset($mhm_cur->module) || $mhm_cur->module !== 'board' || empty($mhm_cur->module_srl))
{
	return;
}

/* 글 읽기 화면만 (document_srl > 0, 실제 문서가 있을 때) */
$mhm_document_srl = (int)Context::get('document_srl');
if ($mhm_document_srl <= 0)
{
	return;
}
$mhm_doc = Context::get('oDocument');
if (!is_object($mhm_doc) || !$mhm_doc->isExists())
{
	$mhm_doc = DocumentModel::getDocument($mhm_document_srl, false, false, false);
}
if (!is_object($mhm_doc) || !$mhm_doc->isExists())
{
	return;
}
$mhm_doc_module_srl = (int)$mhm_doc->get('module_srl');
if ($mhm_doc_module_srl <= 0)
{
	return;
}

/* 이 글이 있는 게시판(모듈) 정보 — 대상 게시판(mid_list) 검사와 게시판 관리자 판정에 쓴다 */
$mhm_doc_mod = ModuleModel::getModuleInfoByModuleSrl($mhm_doc_module_srl);
if (!is_object($mhm_doc_mod) || empty($mhm_doc_mod->module_srl))
{
	$mhm_doc_mod = null;
}

/* 애드온 설정의 대상 게시판(라이믹스 표준 모듈 선택 mid_list·xe_run_method)에 맞지 않으면 아무것도 출력하지 않는다 */
$mhm_doc_mid = ($mhm_doc_mod && isset($mhm_doc_mod->mid)) ? (string)$mhm_doc_mod->mid : '';
if (!mhm_target_allowed($mhm_doc_mid))
{
	return;
}

/* 로그인한 사용자가 애드온 설정 allow_roles 의 허용 역할에 해당해야 한다 — 아니면 CSS/JS/설정 한 줄도 출력하지 않는다.
   최고관리자는 admin 역할로만 판단하고(게시판 관리자 권한이 함께 true 로 나와도 board_admin 으로 세지 않는다),
   board_admin 은 그 글이 있는 게시판의 관리자, author 는 글 작성자 본인일 때다. */
$mhm_logged = Context::get('logged_info');
if (!is_object($mhm_logged) || empty($mhm_logged->member_srl))
{
	return;
}
$mhm_is_admin = (!empty($mhm_logged->is_admin) && $mhm_logged->is_admin === 'Y');
$mhm_is_board_admin = false;
if (!$mhm_is_admin && $mhm_doc_mod)
{
	$mhm_grant = ModuleModel::getGrant($mhm_doc_mod, $mhm_logged);
	$mhm_is_board_admin = !empty($mhm_grant->manager);
}
if (!$mhm_doc_mod && !$mhm_is_admin)
{
	return;
}
$mhm_is_author = mhm_is_author($mhm_doc, $mhm_logged);
$mhm_roles = mhm_roles();
if (!mhm_role_allowed($mhm_roles, $mhm_is_admin, $mhm_is_board_admin, $mhm_is_author))
{
	return;
}
/* 게시판 공통 노트는 최고관리자(admin) 또는 게시판 관리자(board_admin)만 — 글 작성자(author)에게는 [노트] 버튼을 숨긴다 */
$mhm_can_notes = mhm_role_can_notes($mhm_roles, $mhm_is_admin, $mhm_is_board_admin);
/* 모든 글의 백업 정리는 최고관리자(admin)만 */
$mhm_can_purge = mhm_role_can_purge($mhm_roles, $mhm_is_admin);

/* 지금 그리는 게시판(모듈)의 스킨 이름 — 현재 모듈 정보에 skin 이 없으면 모듈 정보를 다시 읽어 확인한다 */
$mhm_board_info = $mhm_cur;
if (!isset($mhm_board_info->skin) && !empty($mhm_cur->module_srl))
{
	$mhm_board_info = ModuleModel::getModuleInfoByModuleSrl((int)$mhm_cur->module_srl);
}

/* 애드온 설정 (배열/객체 어느 쪽이어도 받는다) */
$mhm_info = (isset($addon_info) && is_object($addon_info)) ? $addon_info : (object)((isset($addon_info) && is_array($addon_info)) ? $addon_info : array());

/* mh_viewer 스킨은 자체 메모판이 있다 — 기본값(Y)에서는 건너뛴다 */
$mhm_skip_viewer = !(isset($mhm_info->skip_mh_viewer) && $mhm_info->skip_mh_viewer === 'N');
if ($mhm_skip_viewer)
{
	$mhm_skin = (is_object($mhm_board_info) && isset($mhm_board_info->skin)) ? (string)$mhm_board_info->skin : '';
	$mhm_mskin = (is_object($mhm_board_info) && isset($mhm_board_info->mskin)) ? (string)$mhm_board_info->mskin : '';
	if ($mhm_skin === 'mh_viewer' || $mhm_mskin === 'mh_viewer')
	{
		return;
	}
}

$mhm_btn_position = isset($mhm_info->btn_position) ? (string)$mhm_info->btn_position : 'br';
if (!in_array($mhm_btn_position, array('br', 'tr', 'bl'), true))
{
	$mhm_btn_position = 'br';
}
$mhm_auto_delete = !(isset($mhm_info->auto_delete_applied) && $mhm_info->auto_delete_applied === 'N');

$mhm_config = array(
	'api' => Context::getRequestUri() . 'addons/mh_memo/api.php',
	'srl' => $mhm_document_srl,
	'mid' => $mhm_doc_mid,
	'moduleSrl' => $mhm_doc_module_srl,
	'admin' => $mhm_is_admin,
	'canNotes' => $mhm_can_notes,
	'canPurge' => $mhm_can_purge,
	'btnPosition' => $mhm_btn_position,
	'autoDelete' => $mhm_auto_delete,
);

$mhm_json = json_encode($mhm_config, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT);
Context::addHtmlHeader('<script>window.mhMemoConfig=' . $mhm_json . ';if(window.mhMemoInit){window.mhMemoInit();}</script>');
Context::addCSSFile('./addons/mh_memo/css/memo.css');
/* 라이믹스 2.1 Context::addJsFile($file, $unused1, $unused2, $index, $type) — body 위치에 넣는다 */
Context::addJsFile('./addons/mh_memo/js/memo.js', '', '', 0, 'body');
