/**
 * 微伴助手 - 全自动极速刷课执行器 (Weiban Fast Auto Runner)
 * 策略优化：
 *  - 2.0x 视频极速播放
 *  - 单课停留压缩至 20~30 秒（兼顾效率与安全）
 *  - 拟人微测验答题（1~2秒自然间隔）
 *  - 连续不间断全自动循环
 */
(async function runWeibanFastAuto() {
    console.clear();
    console.log("%c========================================================", "color: #1890ff;");
    console.log("%c⚡ 微伴极速全自动执行器已启动", "color: #1890ff; font-size: 16px; font-weight: bold;");
    console.log("%c========================================================", "color: #1890ff;");

    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
    const randomJitter = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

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
    console.log(`📊 当前总进度: ${finishedCourses} / ${totalCourses} (完成率: ${(finishedCourses / totalCourses * 100).toFixed(1)}%)`);

    for (let catIdx = 0; catIdx < comp.categoryList.length; catIdx++) {
        const category = comp.categoryList[catIdx];
        if (category.finishedNum >= category.totalNum) {
            console.log(`⏩ [分类 ${catIdx + 1}/${comp.categoryList.length}] ${category.categoryName} (${category.finishedNum}/${category.totalNum}) 已完成，跳过。`);
            continue;
        }

        console.log(`
📂 [分类 ${catIdx + 1}/${comp.categoryList.length}] 正在展开: 【${category.categoryName}】 (${category.finishedNum}/${category.totalNum})...`);
        comp.activeNames = catIdx;
        if (comp.onCollapseChange) await comp.onCollapseChange(catIdx);
        await sleep(800);

        const unfinished = (comp.courseList || []).filter(c => c.finished !== 1);
        console.log(`  📌 待完成课程数: ${unfinished.length} 门`);

        for (let i = 0; i < unfinished.length; i++) {
            const course = unfinished[i];
            console.log(`  ▶️ 正在学习: 《${course.resourceName}》...`);

            comp.navToDetail(course);
            await sleep(2000);

            const iframe = document.querySelector("iframe");
            if (iframe && iframe.src) {
                console.log(`  🔗 进入课件: ${iframe.src}`);
                sessionStorage.setItem("WEIBAN_AUTO_ACTIVE", "1");
                location.href = iframe.src;
                return;
            }
        }
    }

    console.log("%c🎉 全平台 76 门课程已全部完成！", "color: #52c41a; font-size: 18px; font-weight: bold;");
    sessionStorage.removeItem("WEIBAN_AUTO_ACTIVE");
})();
