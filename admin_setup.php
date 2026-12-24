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
