// ==UserScript==
// @name         微伴助手全自动极速刷课与答题助手 (Weiban Fast Helper)
// @namespace    https://github.com/L20wang/weiban-auto-helper
// @version      1.2.0
// @description  中央财经大学及全国高校微伴安全教育网课全自动极速完成：支持 2.0x 视频加速、微测验秒级自适应答题、20~25s 高效过课与自动循环。
// @author       LeoWang
// @match        https://weiban.mycourse.cn/*
// @match        https://mcwk.mycourse.cn/*
// @grant        none
// @run-at       document-end
// ==/UserScript==

(function () {
    'use strict';

    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
    const randomJitter = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

    // 全局防切屏失焦阻断
    window.addEventListener('blur', (e) => e.stopImmediatePropagation(), true);
    document.addEventListener('visibilitychange', (e) => e.stopImmediatePropagation(), true);

    // ==========================================
    // 1. 课件播放器页面 (mcwk.mycourse.cn) 极速处理
    // ==========================================
    if (location.host.includes('mcwk.mycourse.cn')) {
        window.addEventListener('load', async () => {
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
                await sleep(1500);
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
        });
    }

    // ==========================================
    // 2. 评论结算页面 (#/wk/comment) 自动返回
    // ==========================================
    if (location.href.includes('#/wk/comment')) {
        window.addEventListener('load', async () => {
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

            const rootEl = document.querySelector('#app') || document.body;
            if (rootEl && rootEl.__vue__) {
                const comp = findWkComment(rootEl.__vue__);
                if (comp && typeof comp.backProject === 'function') {
                    comp.backProject();
                }
            }
        });
    }

    // ==========================================
    // 3. 课程列表页 (#/course) 自动循环
    // ==========================================
    if (location.href.includes('#/course')) {
        window.addEventListener('load', async () => {
            if (sessionStorage.getItem('WEIBAN_AUTO_ACTIVE') === '1') {
                console.log('[微伴助手] 自动衔接下一门课程...');
                await sleep(3000); // 3 秒自然过渡
                if (typeof window.runWeibanFastAuto === 'function') {
                    window.runWeibanFastAuto();
                }
            }
        });
    }
})();
