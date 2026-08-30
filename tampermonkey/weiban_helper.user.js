// ==UserScript==
// @name         微伴助手全自动极速刷课与答题助手 (Weiban Fast Helper)
// @namespace    https://github.com/L20wang/weiban-auto-helper
// @version      1.3.0
// @description  中央财经大学及全国高校微伴安全教育网课全自动极速完成：2.0x 视频加速、微测验秒级自适应答题，列表页 → 课件播放器 → 结算页跨页全自动接力循环。
// @author       LeoWang
// @match        https://weiban.mycourse.cn/*
// @match        https://mcwk.mycourse.cn/*
// @grant        none
// @run-at       document-end
// ==/UserScript==

(function () {
    'use strict';

    const ACTIVE_FLAG = 'WEIBAN_AUTO_ACTIVE';   // 跨页接力开关（sessionStorage 同标签页跨导航保留）
    const DONE_COUNTER = 'WEIBAN_AUTO_DONE';    // 已启动课程计数（用于批次休眠）
    const BATCH_SIZE = 10;                      // 每完成 N 门休息一次，0 = 不休息（见 docs/ARCHITECTURE.md 防风控节奏）

    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
    const randomJitter = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

    // @run-at document-end 时 load 尚未触发；万一已触发则立即执行
    const onReady = (fn) => {
        if (document.readyState === 'complete') fn();
        else window.addEventListener('load', fn);
    };

    // 全局防切屏失焦阻断
    window.addEventListener('blur', (e) => e.stopImmediatePropagation(), true);
    document.addEventListener('visibilitychange', (e) => e.stopImmediatePropagation(), true);

    // ==========================================
    // 1. 课程列表页 (weiban.mycourse.cn)：遍历器 + 接力入口
    //
    //    每次调用只推进一门课；后续链路由各页面上的本脚本实例接力：
    //    location.href 跳转课件页(mcwk) → 播放器自动完成 → 重定向结算页(#/wk/comment)
    //    → backProject() 回到列表页(#/course) → load / hashchange 再次触发本函数
    // ==========================================
    async function runWeibanFastAuto() {
        if (window.__weibanAutoRunning) return; // 防重入
        window.__weibanAutoRunning = true;

        try {
            // 防风控批次休眠
            const doneCount = parseInt(sessionStorage.getItem(DONE_COUNTER) || '0', 10);
            if (BATCH_SIZE > 0 && doneCount > 0 && doneCount % BATCH_SIZE === 0) {
                const restSec = randomJitter(180, 300);
                console.log(`[微伴助手] 已连续完成 ${doneCount} 门，防风控休眠 ${restSec} 秒...`);
                for (let s = restSec; s > 0; s -= 30) {
                    console.log(`  ⏳ 剩余休眠 ${s} 秒`);
                    await sleep(Math.min(30000, s * 1000));
                }
            }

            function findCourseComponent(vm) {
                if (!vm) return null;
                if (vm.categoryList && vm.courseList) return vm;
                if (vm.$children && vm.$children.length) {
                    for (const child of vm.$children) {
                        const found = findCourseComponent(child);
                        if (found) return found;
                    }
                }
                return null;
            }

            // 结算页返回后 SPA 需要重新挂载，轮询等待组件就绪
            const rootEl = document.querySelector('#app') || document.body;
            let comp = null;
            const compDeadline = Date.now() + 10000;
            while (Date.now() < compDeadline) {
                comp = findCourseComponent(rootEl && rootEl.__vue__);
                if (comp && comp.categoryList && comp.categoryList.length) break;
                await sleep(400);
            }
            if (!comp) {
                console.error('❌ [微伴助手] 未找到课程列表组件，请确认停留在微课列表页 (#/course)');
                sessionStorage.removeItem(ACTIVE_FLAG);
                return;
            }

            const totalCourses = comp.categoryList.reduce((acc, c) => acc + (c.totalNum || 0), 0);
            const finishedCourses = comp.categoryList.reduce((acc, c) => acc + (c.finishedNum || 0), 0);
            const pct = totalCourses ? (finishedCourses / totalCourses * 100).toFixed(1) : '0.0';
            console.log(`📊 当前总进度: ${finishedCourses} / ${totalCourses} (完成率: ${pct}%)`);

            for (let catIdx = 0; catIdx < comp.categoryList.length; catIdx++) {
                const category = comp.categoryList[catIdx];
                if ((category.finishedNum || 0) >= (category.totalNum || 0)) {
                    console.log(`⏩ 分类【${category.categoryName}】(${category.finishedNum}/${category.totalNum}) 已完成，跳过。`);
                    continue;
                }

                console.log(`📂 正在展开分类: 【${category.categoryName}】...`);
                comp.activeNames = catIdx;
                if (typeof comp.onCollapseChange === 'function') {
                    await comp.onCollapseChange(catIdx);
                }

                // 等待该分类的课程列表渲染
                let waited = 0;
                while (!(comp.courseList && comp.courseList.length) && waited < 5000) {
                    await sleep(300);
                    waited += 300;
                }
                if (!(comp.courseList && comp.courseList.length)) {
                    console.warn(`⚠️ 分类【${category.categoryName}】课程列表加载超时，跳过。`);
                    continue;
                }

                const unfinished = (comp.courseList || []).filter(c => c.finished !== 1);
                if (!unfinished.length) continue;

                for (const course of unfinished) {
                    console.log(`▶️ 正在学习: 《${course.resourceName}》...`);
                    comp.navToDetail(course);

                    // 轮询等待课件 iframe 出现（navToDetail 渲染是异步的，固定 sleep 不可靠）
                    let iframe = null;
                    const iframeDeadline = Date.now() + 15000;
                    while (Date.now() < iframeDeadline) {
                        iframe = document.querySelector("iframe[src*='mcwk.mycourse.cn']");
                        if (iframe && iframe.src) break;
                        await sleep(400);
                    }
                    if (!(iframe && iframe.src)) {
                        // 少数资源可能以新标签页打开而非 iframe：提示后尝试下一门
                        console.warn(`⚠️ 未捕获到《${course.resourceName}》的课件 iframe，尝试下一门...`);
                        continue;
                    }

                    console.log(`🔗 进入课件: ${iframe.src}`);
                    sessionStorage.setItem(DONE_COUNTER, String(doneCount + 1));
                    sessionStorage.setItem(ACTIVE_FLAG, '1');
                    location.href = iframe.src; // 整页跳转，由 mcwk 分支接力；当前环境随之销毁，属预期
                    return;
                }
            }

            console.log('%c🎉 所有课程已全部完成！', 'color: #52c41a; font-size: 18px; font-weight: bold;');
            sessionStorage.removeItem(ACTIVE_FLAG);
            sessionStorage.removeItem(DONE_COUNTER);
        } finally {
            window.__weibanAutoRunning = false;
        }
    }

    if (location.host.includes('weiban.mycourse.cn')) {
        // @grant none → 注入页面上下文，控制台脚本可直接调用 window.runWeibanFastAuto()
        window.runWeibanFastAuto = runWeibanFastAuto;

        // 接力入口：结算页 backProject() 可能整页刷新(load)或 SPA 内 hash 跳转(hashchange)回列表页
        const maybeResume = () => {
            const route = (location.hash || '').split('?')[0];
            if (route !== '#/course') return;
            if (sessionStorage.getItem(ACTIVE_FLAG) !== '1') return;
            runWeibanFastAuto();
        };
        onReady(maybeResume);
        window.addEventListener('hashchange', maybeResume);
    }

    // ==========================================
    // 2. 课件播放器页面 (mcwk.mycourse.cn) 极速处理
    // ==========================================
    if (location.host.includes('mcwk.mycourse.cn')) {
        onReady(async () => {
            console.log('%c[微伴助手] 课件已载入，执行自动化流程...', 'color: #1890ff; font-weight: bold;');
            await sleep(1500);

            // 1.1 视频类课件 (2.0x 播放 + 安全快进)
            const video = document.querySelector('video');
            if (video) {
                video.muted = true;
                video.playbackRate = 2.0;
                try { await video.play(); } catch (e) { }

                // 播放数秒后平滑跳至尾部
                await sleep(3500);
                if (video.duration > 3) {
                    video.currentTime = video.duration - 1;
                }
                try { await video.play(); } catch (e) { }

                // 等待播放器因 ended 事件自行结算；6 秒未触发则显式兜底
                // （v1.2.0 此处直接 return，视频课件从不调用 finishWxCourse，
                //   一旦播放器自身回调未触发就会永远卡在这一门）
                const endedFired = await Promise.race([
                    new Promise(res => video.addEventListener('ended', () => res(true), { once: true })),
                    sleep(6000).then(() => false),
                ]);
                if (!endedFired) {
                    if (typeof finishWxCourse === 'function') {
                        console.log('[微伴助手] 视频未触发 ended，主动调用 finishWxCourse 兜底...');
                        finishWxCourse();
                    } else {
                        console.warn('[微伴助手] 视频已播至末尾但无法触发结算，请手动点击完成按钮。');
                    }
                }

                // 看门狗：若 ended 已触发但平台结算跳转失败，给出提示避免静默卡死
                await sleep(8000);
                if (location.host.includes('mcwk.mycourse.cn')) {
                    console.warn('[微伴助手] 未检测到自动跳转到结算页，请手动点击"完成/返回"按钮；回到列表页后脚本会自动接力下一门。');
                }
                return;
            }

            // 1.2 交互幻灯片与互动微课
            const btnStart = document.querySelector('.btn-start');
            if (btnStart) {
                btnStart.click();
                await sleep(400);
            }

            // 快速翻页
            for (let i = 0; i <= 25; i++) {
                const nextBtn = document.querySelector(`.page-${i} .btn-next, .btn-next`);
                if (nextBtn) {
                    nextBtn.click();
                    await sleep(180);
                }
            }

            // 特殊图文交互盒子快速激活
            const p01Sel = ['.p0103', '.p0104', '.p0105', '.p0106', '.p0107', '.p0108'];
            for (const sel of p01Sel) {
                const el = document.querySelector(sel);
                if (el) {
                    el.click();
                    await sleep(150);
                    const prev1 = document.querySelector('.pagebox_active .btn-prev1');
                    if (prev1) { prev1.click(); await sleep(150); }
                }
            }
            const next1 = document.querySelector('.btn-next1');
            if (next1) { next1.click(); await sleep(300); }

            for (let i = 1; i <= 6; i++) {
                const p13 = document.querySelector(`.p13_${i}`);
                if (p13) { p13.click(); await sleep(150); }
                const mbg = document.querySelector('.mbg13');
                if (mbg) { mbg.click(); await sleep(150); }
            }

            const btnCe = document.querySelector('.btn-ce');
            if (btnCe) { btnCe.click(); await sleep(400); }

            // 1.3 课后微测验自适应答题 (1~2秒自然答题)
            if (typeof getQuestions === 'function' && typeof saveExamQuestion === 'function') {
                try {
                    const raw = await getQuestions();
                    const qData = typeof raw === 'string' ? JSON.parse(raw) : raw;
                    const examList = (qData && qData.data && qData.data.examQuestionList) || [];

                    for (let i = 0; i < examList.length; i++) {
                        const q = examList[i];
                        if (q.optionList && q.optionList.length) {
                            for (const opt of q.optionList) {
                                const res = await saveExamQuestion(JSON.stringify([opt.id]), q.id);
                                if (res.isRight == 1) {
                                    const input = document.querySelector(`input[value="${opt.id}"]`);
                                    if (input) {
                                        input.checked = true;
                                        const label = input.closest('label') || input.parentElement;
                                        if (label) label.click();
                                    }
                                    await sleep(400);
                                    const btnAq = document.querySelector(`.btn-aq-0${i}, .btn-aq`);
                                    if (btnAq) btnAq.click();
                                    await sleep(1800); // 1.8秒拟人间隔
                                    break;
                                }
                            }
                        }
                    }
                } catch (e) {
                    console.warn('[微伴助手] 微测验处理提示:', e);
                }
            }

            // 1.4 触发完成
            const btnNextEnd = document.querySelector('.btn-next-end');
            if (btnNextEnd) btnNextEnd.click();

            if (typeof callApinext === 'function') {
                callApinext('next', 1, typeof nonstrMap !== 'undefined' ? nonstrMap : new Map());
            }

            await sleep(800);
            if (typeof finishWxCourse === 'function') {
                console.log('[微伴助手] 触发 finishWxCourse 完成事件...');
                finishWxCourse();
            }

            // 看门狗：8 秒后仍在播放器域，说明自动跳转未发生，提示手动返回（避免静默卡死）
            await sleep(8000);
            if (location.host.includes('mcwk.mycourse.cn')) {
                console.warn('[微伴助手] 未检测到自动跳转到结算页，请手动点击"完成/返回"按钮；回到列表页后脚本会自动接力下一门。');
            }
        });
    }

    // ==========================================
    // 3. 评论结算页面 (#/wk/comment) 自动返回
    // ==========================================
    if (location.href.includes('#/wk/comment')) {
        onReady(async () => {
            console.log('[微伴助手] 结算评论页，自动返回课程列表...');
            await sleep(1200);

            function findWkComment(vm) {
                if (!vm) return null;
                if (vm.$options._componentTag === 'WkComment' || vm.$options.name === 'WkComment') return vm;
                if (vm.$children && vm.$children.length) {
                    for (const child of vm.$children) {
                        const found = findWkComment(child);
                        if (found) return found;
                    }
                }
                return null;
            }

            // 组件可能晚于 document-end 挂载，轮询等待
            const rootEl = document.querySelector('#app') || document.body;
            let comp = null;
            const deadline = Date.now() + 6000;
            while (Date.now() < deadline) {
                comp = findWkComment(rootEl && rootEl.__vue__);
                if (comp) break;
                await sleep(500);
            }

            if (comp && typeof comp.backProject === 'function') {
                comp.backProject();
            } else {
                console.warn('[微伴助手] 未找到 WkComment 组件，请手动点击返回；回到列表页后脚本会自动接力。');
            }
        });
    }
})();
