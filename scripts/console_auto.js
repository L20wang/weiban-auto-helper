/**
 * 微伴助手 - 控制台启动器 (Weiban Console Launcher)
 *
 * ⚠️ 工作原理说明（重要）：
 *   浏览器控制台脚本的执行环境只属于当前页面。本脚本通过 location.href
 *   跳转到课件播放器域 (mcwk.mycourse.cn) 的那一刻，当前控制台脚本即被销毁，
 *   因此控制台方式单独使用【无法】实现全自动循环 —— 必须由油猴脚本
 *   (tampermonkey/weiban_helper.user.js) 在后续页面（课件页 / 结算页 / 列表页）
 *   接力执行，才能完成 mcwk → 结算 → 下一门 的闭环。
 *
 * 用法：
 *   1.（推荐）已安装油猴脚本：粘贴运行本脚本即可全自动循环；
 *   2. 未安装油猴脚本：本脚本退化为"单课模式"，只推进第一门未完成课程；
 *      跳转后可在课件页 Console 粘贴 scripts/pure_dom_runner.js 完成该课。
 *
 * ❓ Console 中的跨域报错可忽略：
 *   Blocked a frame with origin "https://weiban.mycourse.cn" from accessing a
 *   frame with origin "https://mcwk.mycourse.cn" ...
 *   这是微伴平台自己的详情页代码在探测跨域课件 iframe 时产生的浏览器安全提示，
 *   与本脚本无关（本脚本只读取 iframe.src —— 读取该属性是跨源允许的操作），
 *   不影响任何流程，修复后依然会出现，可放心忽略。
 */
(async function () {
    console.clear();
    console.log("%c========================================================", "color: #1890ff;");
    console.log("%c⚡ 微伴极速全自动执行器已启动", "color: #1890ff; font-size: 16px; font-weight: bold;");
    console.log("%c========================================================", "color: #1890ff;");

    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    // ---------- 模式一：油猴脚本已注入（@grant none → 与页面共享 window） ----------
    // 直接复用油猴的遍历器，之后由油猴在 mcwk / 结算页 / 列表页接力，实现全自动循环。
    if (typeof window.runWeibanFastAuto === 'function') {
        console.log("[微伴助手] 检测到油猴脚本遍历器，开始全自动循环...");
        sessionStorage.setItem("WEIBAN_AUTO_ACTIVE", "1");
        window.runWeibanFastAuto();
        return;
    }

    // ---------- 模式二：单课模式（未安装油猴脚本） ----------
    console.warn(
        "[微伴助手] 未检测到油猴脚本：控制台脚本无法在页面跳转后存活，本次仅推进一门课。\n" +
        "跳转后可在课件页 Console 粘贴 scripts/pure_dom_runner.js 完成该课；\n" +
        "如需全自动循环，请先安装 tampermonkey/weiban_helper.user.js。"
    );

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

    const rootEl = document.querySelector("#app") || document.body;
    const comp = findCourseComponent(rootEl.__vue__);
    if (!comp) {
        console.error("❌ 未找到微伴课程列表组件，请确保停留在微课列表页 (#/course)");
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
        if (typeof comp.onCollapseChange === 'function') await comp.onCollapseChange(catIdx);

        // 等待课程列表渲染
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

            // 轮询等待课件 iframe 出现（比固定 sleep(2000) 更可靠）
            let iframe = null;
            const deadline = Date.now() + 15000;
            while (Date.now() < deadline) {
                iframe = document.querySelector("iframe[src*='mcwk.mycourse.cn']");
                if (iframe && iframe.src) break;
                await sleep(400);
            }
            if (!(iframe && iframe.src)) {
                console.warn(`⚠️ 未捕获到《${course.resourceName}》的课件 iframe，尝试下一门...`);
                continue;
            }

            console.log(`🔗 进入课件: ${iframe.src}`);
            console.log("%cℹ️ 未安装油猴脚本：跳转后控制台脚本将失效。\n   可在课件页 Console 粘贴 scripts/pure_dom_runner.js 完成本课，或安装油猴脚本实现全自动。", "color: #faad14;");
            sessionStorage.setItem("WEIBAN_AUTO_ACTIVE", "1");
            location.href = iframe.src;
            return;
        }
    }

    console.log("%c🎉 所有课程已全部完成！", "color: #52c41a; font-size: 18px; font-weight: bold;");
    sessionStorage.removeItem("WEIBAN_AUTO_ACTIVE");
})();
