<?php
/**
 * MH 관리자 메모판 (mh_memo) — 애드온 설정 화면 '대상' 목록 정리
 *
 * 위치: ./addons/mh_memo/admin_setup.php
 *
 * mh_memo.addon.php 가 관리자 애드온 설정 화면(module=admin, act=dispAddonAdminSetup,
 * selected_addon=mh_memo)에서만 이 파일을 불러 mhm_admin_setup_filter() 를 실행한다.
 * 라이믹스 코어(modules/addon/tpl/setup_addon.html)는 건드리지 않고, 코어가 그리는
 * '대상' 모듈 체크박스 목록에서 게시판(board)이 아닌 모듈을 화면에서만 걸러 낸다.
 *
 *  - 실제 board 모듈 mid 목록은 ModuleModel::getMidList() 로 읽어(module === 'board') JS 에 넘긴다.
 *  - 게시판이 아닌 체크박스는 DOM 에서 지운다(저장된 값이 체크되어 있으면 지우지 않고 그대로 둔다).
 *  - 게시판 체크박스가 하나도 남지 않은 분류(fieldset)는 함께 지운다.
 *  - Check all(#check_all) 은 남은 게시판 체크박스만 선택/해제하도록 보정한다.
 *  - 폼에 name="mid_list[]" value="" 인 숨은 표식(input)을 하나 넣는다. 라이믹스 애드온 캐시는
 *    Context::get('mid') 가 빈 값(관리자 화면)일 때도 이 애드온을 실행하도록 mid_list 에 빈 값 표식이
 *    하나 들어 있어야 하는데, 이 화면에서 설정을 저장할 때 그 표식이 빠지지 않게 유지하는 역할이다.
 *    (mhm_target_allowed() 는 빈 값 표식을 무시하므로 게시판 대상 판정에는 영향이 없다.)
 *  - 다만 라이믹스 2.1.45 코어(Context::_filterRequestVar)가 POST 배열의 빈 문자열을 걸러 내 저장하면
 *    표식이 사라지고, 그러면 관리자 화면(mid 가 빈 값)에서 애드온이 실행되지 않아 이 UI 가 통째로
 *    사라진다. 그래서 설정 저장 요청(procAddonAdminSetupAddon)의 before_module_init 에서
 *    mhm_admin_schedule_marker_repair() 를 불러 저장이 끝난 뒤(shutdown) mhm_admin_repair_mid_marker() 로
 *    표식을 다시 넣고 캐시를 다시 만든다.
 */

if (!defined('RX_VERSION') && !defined('__XE__'))
{
	exit();
}

/**
 * 실제 게시판(board) 모듈의 mid 목록
 *
 * @return array
 */
function mhm_admin_setup_board_mids()
{
	$mids = array();
	try
	{
		$list = ModuleModel::getMidList();
		if (is_array($list))
		{
			foreach ($list as $key => $info)
			{
				if (!is_object($info))
				{
					continue;
				}
				if (!isset($info->module) || (string)$info->module !== 'board')
				{
					continue;
				}
				$mid = isset($info->mid) ? (string)$info->mid : (string)$key;
				if ($mid !== '')
				{
					$mids[] = $mid;
				}
			}
		}
	}
	catch (\Throwable $e)
	{
		$mids = array();
	}
	return array_values(array_unique($mids));
}

/**
 * 이 애드온의 관리자 설정 화면에만 CSS/JS 를 덧붙인다.
 *
 * @return void
 */
function mhm_admin_setup_filter()
{
	$logged = Context::get('logged_info');
	if (!is_object($logged) || empty($logged->member_srl) || !isset($logged->is_admin) || $logged->is_admin !== 'Y')
	{
		return;
	}

	$mids = mhm_admin_setup_board_mids();
	if (!count($mids))
	{
		return;
	}
	$mids_json = json_encode($mids, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT);

	$css = '.mhm_admin_board_note{margin:6px 0 10px;padding:6px 10px;border:1px solid #d5e0ec;border-radius:4px;background:#f2f7fc;color:#2f4f6f;font-size:12px;line-height:1.5;display:inline-block}';

	$js = <<<'JS'
(function(){
	var boardMids = __MIDS__;
	function mhmAdminFilterInit(){
		var form = document.querySelector('form.x_form-horizontal') || document.querySelector('form');
		if (!form) { return; }
		var boxes = form.querySelectorAll('input[type="checkbox"][name="mid_list[]"]');
		if (!boxes.length) { return; }
		var boardSet = {};
		for (var i = 0; i < boardMids.length; i++) { boardSet[boardMids[i]] = true; }
		var kept = 0;
		var keptNonBoard = 0;
		var all = Array.prototype.slice.call(boxes);
		for (var j = 0; j < all.length; j++) {
			var cb = all[j];
			if (boardSet[cb.value] === true) { kept++; continue; }
			if (cb.checked) { keptNonBoard++; continue; }
			var wrap = (cb.closest ? cb.closest('label') : null) || cb.parentNode;
			if (wrap && wrap.parentNode) { wrap.parentNode.removeChild(wrap); }
		}
		var fieldsets = form.querySelectorAll('fieldset');
		for (var k = 0; k < fieldsets.length; k++) {
			var fs = fieldsets[k];
			if (!fs.querySelector('input[type="checkbox"][name="mid_list[]"]')) {
				if (fs.parentNode) { fs.parentNode.removeChild(fs); }
			}
		}
		var marker = document.createElement('input');
		marker.type = 'hidden';
		marker.name = 'mid_list[]';
		marker.value = '';
		marker.id = 'mhm_admin_mid_marker';
		form.appendChild(marker);
		var note = document.createElement('div');
		note.id = 'mhm_admin_board_note';
		note.className = 'mhm_admin_board_note';
		note.textContent = '게시판(board) 모듈만 표시 중 (총 ' + kept + '개)' + (keptNonBoard ? ' · 저장된 비게시판 선택 ' + keptNonBoard + '개는 그대로 둠' : '');
		var checkAllLabel = form.querySelector('label[for="check_all"]');
		if (checkAllLabel && checkAllLabel.parentNode) {
			checkAllLabel.parentNode.insertBefore(note, checkAllLabel.nextSibling);
		}
		var checkAll = form.querySelector('#check_all');
		if (checkAll) {
			checkAll.addEventListener('click', function(){
				var on = !!checkAll.checked;
				var list = form.querySelectorAll('input[type="checkbox"][name="mid_list[]"]');
				for (var n = 0; n < list.length; n++) { list[n].checked = on; }
			}, false);
		}
	}
	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', mhmAdminFilterInit, false);
	} else {
		mhmAdminFilterInit();
	}
})();
JS;

	$js = str_replace('__MIDS__', $mids_json, $js);
	Context::addHtmlHeader('<style type="text/css">' . $css . '</style>' . "\n" . '<script type="text/javascript">' . $js . '</script>');
}

/**
 * 설정 저장 요청(POST)의 before_module_init 에서 부른다 — 저장이 끝난 뒤(shutdown) 복구를 예약한다.
 *
 * @return void
 */
function mhm_admin_schedule_marker_repair()
{
	static $scheduled = false;
	if ($scheduled)
	{
		return;
	}
	$scheduled = true;
	register_shutdown_function('mhm_admin_repair_mid_marker');
}

/**
 * 설정 저장 뒤 mid_list 에 빈 값 표식('')을 다시 넣고 애드온 캐시를 다시 만든다.
 *  - 라이믹스 코어의 요청 필터가 POST 배열의 빈 문자열을 걷어 내기 때문에 필요하다.
 *  - 저장된 대상(mid_list)이 비어 있으면 코어 의미대로 '모든 페이지에서 사용'이므로 표식을 넣지 않는다.
 *
 * @return void
 */
function mhm_admin_repair_mid_marker()
{
	try
	{
		if (!class_exists('DB', false))
		{
			return;
		}
		$oDB = DB::getInstance();
		$row = $oDB->query('SELECT extra_vars FROM addons_site WHERE site_srl = 0 AND addon = ?', 'mh_memo')->fetch();
		if (!$row)
		{
			return;
		}
		$ev = @unserialize($row->extra_vars);
		if (!is_object($ev))
		{
			$ev = new stdClass();
		}
		$ml = (isset($ev->mid_list) && is_array($ev->mid_list)) ? $ev->mid_list : array();
		$clean = array();
		foreach ($ml as $m)
		{
			if (!is_scalar($m))
			{
				continue;
			}
			$m = (string)$m;
			if ($m !== '' && !in_array($m, $clean, true))
			{
				$clean[] = $m;
			}
		}
		if (!count($clean))
		{
			return; /* 대상 비어 있음 = 모든 페이지 (표식 불필요) */
		}
		$clean[] = '';
		$ev->mid_list = $clean;

		$ac = getController('addon');
		$res = $ac->doSetup('mh_memo', $ev, 0, 'site');
		if (!is_object($res) || !$res->toBool())
		{
			return;
		}
		$ac->makeCacheFile(0, 'pc', 'site');
		$ac->makeCacheFile(0, 'mobile', 'site');
	}
	catch (Throwable $e)
	{
		/* 복구 실패는 사이트·저장에 영향 없음 */
	}
}
