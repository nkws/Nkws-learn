import { useState, useCallback, useEffect } from "react";
import HomeScreen from "./screens/HomeScreen";
import SubjectScreen from "./screens/SubjectScreen";
import TopicListScreen from "./screens/TopicListScreen";
import ModuleListScreen from "./screens/ModuleListScreen";
import ChatScreen from "./screens/ChatScreen";
import AboutScreen from "./screens/AboutScreen";
import HowToScreen from "./screens/HowToScreen";
import LoginScreen from "./screens/LoginScreen";
import ChildPickerScreen from "./screens/ChildPickerScreen";
import DashboardScreen from "./screens/DashboardScreen";
import MockPaperListScreen from "./screens/MockPaperListScreen";
import MockPaperScreen from "./screens/MockPaperScreen";
import SpellingListsScreen from "./screens/SpellingListsScreen";
import SpellingListEditorScreen from "./screens/SpellingListEditorScreen";
import SpellingTestScreen from "./screens/SpellingTestScreen";
import RewardVideosScreen from "./screens/RewardVideosScreen";
import WritingPracticeScreen from "./screens/WritingPracticeScreen";
import SentenceWritingScreen from "./screens/SentenceWritingScreen";
import ListeningScreen from "./screens/ListeningScreen";
import KokoChatScreen from "./screens/KokoChatScreen";
import { getPaper } from "./topics/mockpapers";
import { useAuth } from "./contexts/AuthContext";
import { getSubjectsForLevel, getTotalStars } from "./utils/constants";
import {
  loadProgress, saveProgress,
  loadModuleVideos, saveModuleVideos,
  loadTopicVideos, saveTopicVideos,
} from "./utils/progress";
import {
  fetchChildren, createChild, updateChild, deleteChild,
  fetchProgress, saveCloudProgress,
  cloudProgressToLocal, cloudToModuleVideos, cloudToTopicVideos,
  cloudToRewardPool, saveCloudRewardPool,
  fetchSubscriptionStatus,
  createPortalSession,
} from "./utils/cloudSync";
import { saveRewardPool } from "./utils/rewardVideos";
import { fetchKokoChatEnabled } from "./utils/kokoChat";

export default function App() {
  const { user, loading, signOut, isConfigured } = useAuth();

  // Auth & child state
  const [skippedLogin, setSkippedLogin] = useState(false);
  const [children, setChildren] = useState([]);
  const [activeChild, setActiveChild] = useState(null);
  const [childrenLoaded, setChildrenLoaded] = useState(false);
  const [isPlus, setIsPlus] = useState(false);
  const [kokoChatEnabled, setKokoChatEnabled] = useState(false);

  // Nav state — always start at home
  const [screen, setScreen] = useState("home");
  const [activeLevel, setActiveLevel] = useState(null);
  const [activeSubject, setActiveSubject] = useState(null);
  const [activeTopic, setActiveTopic] = useState(null);
  const [activeModule, setActiveModule] = useState(null);
  const [activePaperId, setActivePaperId] = useState(null);
  const [activeSpellingListId, setActiveSpellingListId] = useState(null);
  const [activeSpellingLang, setActiveSpellingLang] = useState("en");
  const [activeSpellingKind, setActiveSpellingKind] = useState("spelling");
  const [activeTestMode, setActiveTestMode] = useState("write");
  const [progress, setProgress] = useState(() => loadProgress());
  const [moduleVideos, setModuleVideos] = useState(() => loadModuleVideos());
  const [topicVideos, setTopicVideos] = useState(() => loadTopicVideos());

  // Load children and subscription status when user logs in
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    Promise.all([
      fetchChildren(user.id),
      fetchSubscriptionStatus(user.id),
    ]).then(([kids, subStatus]) => {
      if (!cancelled) {
        setChildren(kids);
        setChildrenLoaded(true);
        setIsPlus(subStatus === "active");
      }
    });
    return () => { cancelled = true; setChildrenLoaded(false); setIsPlus(false); };
  }, [user]);

  // 和Koko聊天 is only shown to accounts the server allows
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    fetchKokoChatEnabled().then((ok) => { if (!cancelled) setKokoChatEnabled(ok); });
    return () => { cancelled = true; setKokoChatEnabled(false); };
  }, [user]);

  // Cloud sync: save progress when it changes (if child selected)
  const syncToCloud = useCallback((prog, modVids, topVids) => {
    if (!activeChild) return;
    saveCloudProgress(activeChild.id, {
      stars: prog.stars,
      moduleStars: prog.moduleStars,
      completedModules: prog.completedModules,
      moduleVideos: modVids,
      topicVideos: topVids,
    });
  }, [activeChild]);

  // When a child is selected, load their cloud progress
  const handleSelectChild = useCallback(async (child) => {
    setActiveChild(child);
    const cloudData = await fetchProgress(child.id);
    if (cloudData) {
      const localProg = cloudProgressToLocal(cloudData);
      const modVids = cloudToModuleVideos(cloudData);
      const topVids = cloudToTopicVideos(cloudData);
      if (localProg) {
        setProgress(localProg);
        saveProgress(localProg);
      }
      if (modVids) { setModuleVideos(modVids); saveModuleVideos(modVids); }
      if (topVids) { setTopicVideos(topVids); saveTopicVideos(topVids); }
      // Reward-video list: cloud is authoritative for this child (null when the
      // reward_pool column isn't there yet, in which case we keep local).
      const rewardPool = cloudToRewardPool(cloudData);
      if (rewardPool) saveRewardPool(child.id, rewardPool);
    } else {
      // No cloud data — start fresh
      const fresh = { stars: 0, moduleStars: {}, completedModules: [], completedTopics: [], lastSession: null };
      setProgress(fresh);
      saveProgress(fresh);
    }
    setScreen("home");
    setActiveLevel(null);
    setActiveSubject(null);
    setActiveTopic(null);
  }, []);

  const handleAddChild = useCallback(async (name, avatar) => {
    if (!user) return;
    const child = await createChild(user.id, name, avatar);
    if (child) setChildren((prev) => [...prev, child]);
  }, [user]);

  const handleEditChild = useCallback(async (childId, updates) => {
    const updated = await updateChild(childId, updates);
    if (updated) {
      setChildren((prev) => prev.map((c) => c.id === childId ? updated : c));
      if (activeChild?.id === childId) setActiveChild(updated);
    }
  }, [activeChild]);

  const handleDeleteChild = useCallback(async (childId) => {
    const ok = await deleteChild(childId);
    if (ok) {
      setChildren((prev) => prev.filter((c) => c.id !== childId));
      if (activeChild?.id === childId) setActiveChild(null);
    }
  }, [activeChild]);

  const handleSignOut = useCallback(async () => {
    await signOut();
    setActiveChild(null);
    setChildren([]);
    setChildrenLoaded(false);
    setSkippedLogin(false);
    setScreen("home");
    setActiveLevel(null);
    setActiveSubject(null);
    setActiveTopic(null);
  }, [signOut]);

  const handleManageSubscription = useCallback(async () => {
    if (!user) return;
    const result = await createPortalSession(user.id);
    if (result === "subscription_stale") {
      // Stale record was cleaned up server-side — refresh UI to show upgrade prompt
      setIsPlus(false);
    } else if (result) {
      window.location.href = result;
    }
  }, [user]);

  const handleModuleVideosChange = useCallback((v) => {
    setModuleVideos(v);
    saveModuleVideos(v);
    syncToCloud(progress, v, topicVideos);
  }, [progress, topicVideos, syncToCloud]);

  const handleTopicVideosChange = useCallback((v) => {
    setTopicVideos(v);
    saveTopicVideos(v);
    syncToCloud(progress, moduleVideos, v);
  }, [progress, moduleVideos, syncToCloud]);

  const handleSetProgress = useCallback((updater) => {
    setProgress((prev) => {
      const updated = typeof updater === "function" ? updater(prev) : updater;
      saveProgress(updated);
      syncToCloud(updated, moduleVideos, topicVideos);
      return updated;
    });
  }, [moduleVideos, topicVideos, syncToCloud]);

  const handleStartModule = useCallback((moduleId) => {
    setActiveModule(moduleId);
    setScreen("chat");
  }, []);

  const handleReattempt = useCallback((moduleId) => {
    handleSetProgress((prev) => {
      const updated = {
        ...prev,
        completedModules: (prev.completedModules || []).filter((id) => id !== moduleId),
      };
      return updated;
    });
    setActiveModule(moduleId);
    setScreen("chat");
  }, [handleSetProgress]);

  const handleResetTopic = useCallback((topicId) => {
    handleSetProgress((prev) => {
      const subjects = getSubjectsForLevel(activeLevel) || [];
      const allModuleIds = [];
      for (const subject of subjects) {
        const topic = subject.topics.find((t) => t.id === topicId);
        if (topic) {
          topic.modules.forEach((m) => allModuleIds.push(m.id));
        }
      }
      const newModuleStars = { ...prev.moduleStars };
      const newCompleted = [...(prev.completedModules || [])];
      for (const id of allModuleIds) {
        delete newModuleStars[id];
        const idx = newCompleted.indexOf(id);
        if (idx !== -1) newCompleted.splice(idx, 1);
      }
      return {
        ...prev,
        moduleStars: newModuleStars,
        completedModules: newCompleted,
        stars: getTotalStars(newModuleStars),
      };
    });
  }, [activeLevel, handleSetProgress]);

  // Show loading spinner while auth initialises
  if (loading) {
    return (
      <div className="screen home-screen" style={{ justifyContent: "center" }}>
        <span className="hero-mascot">🦊</span>
        <p>Loading...</p>
      </div>
    );
  }

  // Auth gate: show login if Supabase is configured and user not logged in
  if (isConfigured && !user && !skippedLogin) {
    return <LoginScreen onSkip={() => setSkippedLogin(true)} />;
  }

  // Child picker: show if logged in but no child selected
  if (isConfigured && user && !activeChild) {
    if (!childrenLoaded) {
      return (
        <div className="screen home-screen" style={{ justifyContent: "center" }}>
          <span className="hero-mascot">🦊</span>
          <p>Loading profiles...</p>
        </div>
      );
    }
    return (
      <ChildPickerScreen
        children={children}
        user={user}
        isPlus={isPlus}
        onSelectChild={handleSelectChild}
        onAddChild={handleAddChild}
        onEditChild={handleEditChild}
        onDeleteChild={handleDeleteChild}
        onSignOut={handleSignOut}
      />
    );
  }

  if (screen === "dashboard" && activeChild) {
    return (
      <DashboardScreen
        child={activeChild}
        progress={progress}
        isPlus={isPlus}
        onBack={() => setScreen("home")}
      />
    );
  }

  if (screen === "howto") {
    return <HowToScreen onBack={() => setScreen("home")} />;
  }

  if (screen === "about") {
    return <AboutScreen onBack={() => setScreen("home")} />;
  }

  if (screen === "reward-videos") {
    return (
      <RewardVideosScreen
        activeChild={activeChild}
        onSync={(pool) => { if (user && activeChild) saveCloudRewardPool(activeChild.id, pool); }}
        onBack={() => setScreen("home")}
      />
    );
  }

  if (screen === "writing") {
    return <WritingPracticeScreen activeChild={activeChild} onBack={() => setScreen("home")} />;
  }

  if (screen === "sentence-writing") {
    return <SentenceWritingScreen activeChild={activeChild} user={user} onBack={() => setScreen("home")} />;
  }
  if (screen === "listening") {
    return <ListeningScreen activeChild={activeChild} user={user} onBack={() => setScreen("home")} />;
  }

  if (screen === "koko-chat" && kokoChatEnabled && activeChild) {
    return <KokoChatScreen activeChild={activeChild} onBack={() => setScreen("home")} />;
  }

  if (screen === "spelling-test" && activeSpellingListId) {
    return (
      <SpellingTestScreen
        listId={activeSpellingListId}
        mode={activeTestMode}
        activeChild={activeChild}
        onBack={() => setScreen("spelling-editor")}
      />
    );
  }

  if (screen === "spelling-editor" && activeSpellingListId) {
    return (
      <SpellingListEditorScreen
        listId={activeSpellingListId}
        activeChild={activeChild}
        user={user}
        onStartTest={(id, mode) => {
          setActiveSpellingListId(id);
          setActiveTestMode(mode);
          setScreen("spelling-test");
        }}
        onBack={() => {
          setActiveSpellingListId(null);
          setScreen("spelling-lists");
        }}
      />
    );
  }

  if (screen === "spelling-lists") {
    return (
      <SpellingListsScreen
        lang={activeSpellingLang}
        kind={activeSpellingKind}
        activeChild={activeChild}
        user={user}
        onOpenList={(id) => {
          setActiveSpellingListId(id);
          setScreen("spelling-editor");
        }}
        onBack={() => setScreen("home")}
      />
    );
  }

  if (screen === "chat" && activeModule && activeTopic && activeSubject && activeLevel) {
    return (
      <ChatScreen
        subjectId={activeSubject}
        topicId={activeTopic}
        moduleId={activeModule}
        level={activeLevel}
        setProgress={handleSetProgress}
        moduleVideos={moduleVideos}
        topicVideos={topicVideos}
        activeChild={activeChild}
        onBack={() => setScreen("modules")}
      />
    );
  }

  if (screen === "modules" && activeTopic && activeSubject && activeLevel) {
    return (
      <ModuleListScreen
        subjectId={activeSubject}
        topicId={activeTopic}
        level={activeLevel}
        progress={progress}
        moduleVideos={moduleVideos}
        onModuleVideosChange={handleModuleVideosChange}
        onStartModule={handleStartModule}
        onReattempt={handleReattempt}
        onResetTopic={handleResetTopic}
        onBack={() => setScreen("topics")}
      />
    );
  }

  if (screen === "topics" && activeSubject && activeLevel) {
    return (
      <TopicListScreen
        subjectId={activeSubject}
        level={activeLevel}
        progress={progress}
        topicVideos={topicVideos}
        onTopicVideosChange={handleTopicVideosChange}
        onSelectTopic={(topicId) => { setActiveTopic(topicId); setScreen("modules"); }}
        onBack={() => setScreen("subjects")}
      />
    );
  }

  if (screen === "subjects" && activeLevel) {
    return (
      <SubjectScreen
        level={activeLevel}
        onSelectSubject={(subjectId) => { setActiveSubject(subjectId); setScreen("topics"); }}
        onPSLEPrep={() => setScreen("papers")}
        onBack={() => setScreen("home")}
      />
    );
  }

  if (screen === "papers" && activeLevel) {
    return (
      <MockPaperListScreen
        level={activeLevel}
        isPlus={isPlus}
        user={user}
        onStartPaper={(paperId) => { setActivePaperId(paperId); setScreen("paper"); }}
        onBack={() => setScreen("subjects")}
      />
    );
  }

  if (screen === "paper" && activePaperId && getPaper(activePaperId)) {
    return (
      <MockPaperScreen
        paper={getPaper(activePaperId)}
        onExit={() => { setActivePaperId(null); setScreen("papers"); }}
        onPracticeTopic={(level, subjectId, topicId, moduleId) => {
          setActiveLevel(level);
          setActiveSubject(subjectId);
          setActiveTopic(topicId);
          setActiveModule(moduleId);
          setActivePaperId(null);
          setScreen("chat");
        }}
      />
    );
  }

  return (
    <HomeScreen
      progress={progress}
      activeChild={activeChild}
      user={user}
      isPlus={isPlus}
      onSelectLevel={(level) => { setActiveLevel(level); setScreen("subjects"); }}
      onDashboard={() => setScreen("dashboard")}
      onSwitchChild={() => setActiveChild(null)}
      onManageSubscription={handleManageSubscription}
      onSignOut={handleSignOut}
      onSignIn={() => setSkippedLogin(false)}
      onHowTo={() => setScreen("howto")}
      onAbout={() => setScreen("about")}
      onRewardVideos={() => setScreen("reward-videos")}
      onCharacterWriting={() => setScreen("writing")}
      onSentenceWriting={() => setScreen("sentence-writing")}
      onListening={() => setScreen("listening")}
      onKokoChat={kokoChatEnabled && activeChild ? () => setScreen("koko-chat") : undefined}
      onEnglishSpelling={() => {
        setActiveSpellingLang("en");
        setActiveSpellingKind("spelling");
        setScreen("spelling-lists");
      }}
      onChineseDictation={() => {
        setActiveSpellingLang("zh");
        setActiveSpellingKind("tingxie");
        setScreen("spelling-lists");
      }}
      onPinyinPractice={() => {
        setActiveSpellingLang("zh");
        setActiveSpellingKind("pinyin");
        setScreen("spelling-lists");
      }}
    />
  );
}
