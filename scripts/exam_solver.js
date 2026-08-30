/**
 * 微伴助手 - 期末结业在线考试全自动智能答题器 (Exam Solver Pro)
 * 适配页面: https://weiban.mycourse.cn/#/exam/test 或安全教育答题
 * 
 * 核心特性：
 * 1. 🌐 云端开源题库实时同步 (直连 GitHub / jsDelivr CDN)
 * 2. 🧠 题干模糊匹配 + 启发式安全规范规则引擎 (零配置、免 API Key)
 * 3. 🔒 零数据收集与纯只读设计 (Zero Telemetry & Read-Only)
 * 4. 🚀 拟人化作答耗时 (useTime) 与原生 Vuex 安全交卷
 */
(async function runExamSolverPro() {
    console.clear();
    console.log("%c========================================================", "color: #722ed1;");
    console.log("%c🌐 微伴云端题库智能考试引擎已启动 (v1.3.0 Clean Edition)", "color: #722ed1; font-size: 16px; font-weight: bold;");
    console.log("%c========================================================", "color: #722ed1;");

    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    // 1. 从云端拉取开发者维护的官方全量题库 (纯只读)
    const CLOUD_TIKU_URLS = [
        "https://cdn.jsdelivr.net/gh/L20wang/weiban-auto-helper@main/data/question_bank.json",
        "https://raw.githubusercontent.com/L20wang/weiban-auto-helper/main/data/question_bank.json"
    ];

    let cloudBank = [];
    for (const url of CLOUD_TIKU_URLS) {
        try {
            console.log(`🌐 正在同步官方全量题库: ${url}...`);
            const res = await fetch(url, { cache: "no-cache" });
            if (res.ok) {
                const data = await res.json();
                cloudBank = data.questions || [];
                console.log(`%c✅ 题库载入成功！已就绪 ${cloudBank.length} 道标准试题答案`, "color: #52c41a; font-weight: bold;");
                break;
            }
        } catch (e) {
            console.warn(`  ⚠️ 镜像源同步跳过，尝试备用源...`);
        }
    }

    function findExamComponent(vm) {
        if (!vm) return null;
        if (vm.questionList || vm.saveAnswer || vm.submitPaper || vm.paperInfo) return vm;
        if (vm.$children && vm.$children.length) {
            for (const child of vm.$children) {
                const found = findExamComponent(child);
                if (found) return found;
            }
        }
        return null;
    }

    const rootEl = document.querySelector("#app") || document.body;
    const comp = findExamComponent(rootEl.__vue__);
    if (!comp) {
        console.error("❌ 未检测到考试答题组件，请确保停留在考试页面 (#/exam/test)");
        return;
    }

    const questions = comp.questionList || [];
    console.log(`📋 检测到试卷总题数: ${questions.length} 题`);
    if (!questions.length) {
        console.warn("⚠️ 试卷题目尚未加载完成，请稍候重试。");
        return;
    }

    const user = JSON.parse(localStorage.getItem("user") || "{}");
    const tenantCode = user.tenantCode || "10000009";
    const userId = user.userId;
    const userExamPlanId = comp.userExamPlanId || (comp.paperInfo && comp.paperInfo.id);

    console.log(`👤 考生: ${user.realName || user.nickName} | 计划ID: ${userExamPlanId}`);

    // 题库模糊匹配
    function matchAnswerFromBank(title, options) {
        if (!cloudBank || !cloudBank.length) return null;
        const cleanTitle = title.replace(/[，。？！、\s\(\)\（\）]/g, "");
        const matched = cloudBank.find(item => {
            const itemTitle = item.title.replace(/[，。？！、\s\(\)\（\）]/g, "");
            return itemTitle.includes(cleanTitle) || cleanTitle.includes(itemTitle);
        });

        if (matched && matched.answers && matched.answers.length) {
            const matchedIds = [];
            for (const ansText of matched.answers) {
                const opt = options.find(o => o.content && (o.content.includes(ansText) || ansText.includes(o.content)));
                if (opt) matchedIds.push(opt.id);
            }
            if (matchedIds.length) return matchedIds;
        }
        return null;
    }

    // 2. 依次自动作答
    for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        const title = q.title || q.content || "";
        const options = q.optionList || [];
        console.log(`\n[${i + 1}/${questions.length}] 作答试题: ${title}`);

        let selectedOptionIds = [];

        // 策略 A: 云端标准题库匹配
        const bankMatched = matchAnswerFromBank(title, options);
        if (bankMatched && bankMatched.length) {
            selectedOptionIds = bankMatched;
            console.log(`  🎯 [标准题库命中]`, selectedOptionIds);
        } else {
            // 策略 B: 启发式安全常识规则引擎
            if (q.type == 2) {
                selectedOptionIds = options.map(o => o.id);
                console.log(`  💡 [多选全选策略]`, selectedOptionIds);
            } else if (q.type == 3) {
                const trueOpt = options.find(o => o.content.includes("正确") || o.content.includes("对"));
                selectedOptionIds = [trueOpt ? trueOpt.id : options[0].id];
                console.log(`  💡 [判断题优选策略]`, selectedOptionIds);
            } else {
                const safeOpt = options.find(o => 
                    o.content.includes("12339") || o.content.includes("110") || 
                    o.content.includes("报警") || o.content.includes("报告") ||
                    o.content.includes("洗眼器") || o.content.includes("切断") ||
                    o.content.includes("湿毛巾") || o.content.includes("低姿")
                );
                selectedOptionIds = [safeOpt ? safeOpt.id : options[0].id];
                console.log(`  💡 [单选题安全特征推断]`, selectedOptionIds);
            }
        }

        // 拟人耗时
        const randomUseTime = Math.floor(Math.random() * 1500) + 2000;
        await sleep(randomUseTime);

        // 提交作答记录
        try {
            if (comp.$store) {
                await comp.$store.dispatch("recordExamPaperQuestion", {
                    userExamPlanId: userExamPlanId,
                    questionId: q.id,
                    useTime: Math.floor(randomUseTime / 1000),
                    answerIds: selectedOptionIds,
                    tenantCode: tenantCode,
                    userId: userId
                });
                console.log(`  ✅ 第 ${i + 1} 题作答完成`);
            }
        } catch (e) {
            console.warn(`  ⚠️ 第 ${i + 1} 题记录提示:`, e);
        }
    }

    console.log("\n%c🎉 全部试题已作答完毕！准备交卷...", "color: #52c41a; font-size: 16px; font-weight: bold;");
    await sleep(2500);

    // 3. 提交试卷
    try {
        if (comp.$store) {
            const res = await comp.$store.dispatch("submitExamPaper", {
                userExamPlanId: userExamPlanId,
                tenantCode: tenantCode
            });
            console.log("%c🏆 试卷提交成功！成绩已结算完毕！", "color: #52c41a; font-size: 18px; font-weight: bold;", res);
        }
    } catch (e) {
        console.error("❌ 提交试卷异常:", e);
    }
})();
