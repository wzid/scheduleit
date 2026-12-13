<script lang="ts">
  import Icon from '$lib/components/Icon.svelte';
  import { check, clipboardCopy, notebookPen, pencil } from '$lib/icons';
  import { flushSync, tick } from 'svelte';
  import { fly, fade, slide } from 'svelte/transition';
  import { shadeGradient } from '$lib/utils';
  import { keyboardClosed } from '$lib/keyboard';
  import type { User } from '$lib/constants';
  import DayTimeRange from '$lib/components/DayTimeRange.svelte';

  import Button from '$lib/components/Button.svelte';
  import Meta from '$lib/components/Meta.svelte';
  import Input from '$lib/components/Input.svelte';
  import { expoInOut } from 'svelte/easing';
  import { beforeNavigate, goto, invalidateAll } from '$app/navigation';

  let { data } = $props();
  const event = data.event;

  let users: Array<User> = $state(data.users);

  $effect(() => {
    users = data.users;
  });

  // derived helps it update the shades when the users change
  const shades = $derived(shadeGradient(users.length));

  /** Whose times are being recorded. Someone new has no id: they are added when they save. */
  type Editing = { id: string | null; name: string; password: string | null };
  let editing = $state.raw<Editing | null>(null);
  const recording = $derived(editing !== null);

  let open = $state(false);
  /** Shown to copy by hand when the browser does not let us copy it. */
  let linkToCopy = $state<string | null>(null);
  let linkInput = $state<HTMLInputElement>();

  async function copyLink() {
    const link = new URL(`/e/${event.id}`, window.location.href).toString();
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // blocked by the browser, or an in-app browser without clipboard access
      linkToCopy = link;
      await tick();
      linkInput?.select();
      return;
    }
    linkToCopy = null;
    open = true;
    setTimeout(() => {
      open = false;
    }, 1000);
  }

  // https://svelte.dev/tutorial/svelte/component-this
  // https://svelte.dev/docs/svelte/bind#bind:this
  let dayTimeRange: DayTimeRange;
  let results: HTMLElement;

  const startEditing = async (person: Editing) => {
    saveError = null;
    editing = person;
    // the name form closes above the grid, which moves the grid
    await Promise.all([
      new Promise((done) => setTimeout(done, 150)),
      tick().then(() => formClosed)
    ]);
    if (!(await keyboardClosed()) || editing !== person) return;
    // with a long list of people the grid can start below the screen
    if (results.getBoundingClientRect().top > window.innerHeight * 0.6) {
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      results.scrollIntoView({ behavior: still ? 'instant' : 'smooth', block: 'start' });
    }
  };

  const stopEditing = () => {
    saveError = null;
    discardThen = null;
    editing = null;
  };

  // START UNSAVED CHANGES
  // What to do once the person agrees to discard their changes; null when not asking.
  let discardThen = $state.raw<(() => void) | null>(null);

  const hasUnsavedChanges = () => recording && dayTimeRange.hasChanges();

  /** Stop recording and do `next`, asking first if that would lose picked times. */
  const leaveEditing = (next: () => void = () => {}) => {
    if (hasUnsavedChanges()) {
      discardThen = next;
    } else {
      stopEditing();
      next();
    }
  };

  const discard = () => {
    const next = discardThen;
    stopEditing();
    next?.();
  };

  beforeNavigate((navigation) => {
    if (!hasUnsavedChanges()) return;
    navigation.cancel(); // when closing or reloading the tab, this makes the browser ask
    if (navigation.willUnload) return;
    const { to, delta } = navigation;
    discardThen = () => (delta ? history.go(delta) : to && goto(to.url));
  });
  // END UNSAVED CHANGES

  // START NAME FORM
  let nameFormOpen = $state(false);
  let nameInput = $state<HTMLInputElement | null>(null);
  let name = $state('');
  let password = $state('');
  let nameError = $state<string | null>(null);
  let takenBy = $state.raw<User | null>(null);
  /** Pending for as long as the form takes up space on the page. */
  let formClosed = Promise.resolve();
  let markFormClosed = () => {};

  const openNameForm = () => {
    nameError = null;
    takenBy = null;
    // focus right away: phones only open the keyboard during the tap itself
    flushSync(() => (nameFormOpen = true));
    nameInput?.focus();
  };

  const submitName = (e: SubmitEvent) => {
    e.preventDefault();
    const newName = name.trim();
    takenBy = users.find((user) => user.name === newName) ?? null;
    nameError =
      newName === ''
        ? 'Enter your name.'
        : newName.length > 15
          ? 'Use 15 characters or fewer.'
          : null;
    if (takenBy || nameError) return;

    nameFormOpen = false;
    startEditing({ id: null, name: newName, password: password.trim() || null });
    name = password = '';
  };
  // END NAME FORM

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    if (nameFormOpen) {
      nameFormOpen = false;
    } else if (discardThen) {
      discardThen = null;
    } else if (recording) {
      leaveEditing();
      (document.activeElement as HTMLElement)?.blur();
    }
  };

  let saving = $state(false);
  let saveError = $state<string | null>(null);

  const saveAvailability = async () => {
    if (saving || !editing) return;
    saving = true;
    saveError = null;
    const person = editing;
    const availability = dayTimeRange.getAvailabilityString();

    // null: the request never got an answer (offline, connection dropped)
    const res = await fetch('/api/availability', {
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
      body: JSON.stringify({
        eventId: event.id,
        ...(person.id ? { userId: person.id } : { name: person.name }),
        availability,
        password: person.password
      })
    }).catch(() => null);
    const body = await res?.json().catch(() => null);
    saving = false;

    if (res?.status === 409) {
      // someone took the name since this page loaded: choose another, keeping the picked times
      await invalidateAll();
      name = person.name;
      password = person.password ?? '';
      openNameForm();
      takenBy = users.find((user) => user.name === person.name) ?? null;
      return;
    }

    if (!res?.ok) {
      const reason = res
        ? (body?.error ?? 'Something went wrong. Please try again.')
        : 'Check your connection and try again.';
      saveError = `Not saved. ${reason}`;
      return;
    }

    users = person.id
      ? users.map((u) => (u.id === person.id ? { ...u, availability } : u))
      : [
          ...users,
          {
            id: body.userId,
            name: person.name,
            availability,
            hasPassword: person.password ? 1 : 0
          }
        ];
    // the person may have started editing someone else while this was saving
    if (editing === person) stopEditing();
    invalidateAll();
  };

  const logIn = async (user: User, password?: string) => {
    const person = { id: user.id, name: user.name, password: password ?? null };
    if (!user.hasPassword) {
      startEditing(person);
      return;
    }

    const response = await fetch('/api/login', {
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
      body: JSON.stringify({
        userId: user.id,
        password
      })
    }).catch(() => null);

    if (response?.status === 401) {
      const answer = prompt(
        password
          ? 'Invalid password. Enter your password to continue.'
          : 'Enter your password to continue.'
      );
      if (answer) {
        logIn(user, answer);
      }
      return;
    }

    if (!response?.ok) {
      alert('Uh oh! Something went wrong.');
      return;
    }

    startEditing(person);
  };

  const edit = (user: User) => {
    nameFormOpen = false;
    if (editing?.id === user.id) return;
    leaveEditing(() => logIn(user));
  };

  // keep the end of the page reachable above the bar
  let barHeight = $state(0);
  $effect(() => {
    document.body.style.paddingBottom = recording ? `${barHeight}px` : '';
    return () => (document.body.style.paddingBottom = '');
  });
</script>

<Meta title={event.name} />

<svelte:body onkeydown={handleKeyDown} />

<h1 class="text-pretty [overflow-wrap:anywhere]">{event.name}</h1>

<div class="mt-4 flex flex-wrap gap-3">
  <Button onClick={() => leaveEditing(openNameForm)} variant="secondary">
    <Icon path={notebookPen} class="mr-2 h-5 w-5" />
    Record availability
  </Button>
  <div class="relative inline">
    <Button onClick={copyLink} variant="neutral">
      <Icon path={clipboardCopy} class="mr-2 h-5 w-5" />
      Copy link
    </Button>
    {#if open}
      <div
        transition:fly={{ duration: 200, y: -15 }}
        class="absolute left-[.9rem] top-10 mx-auto inline w-fit rounded-lg bg-zinc-700/50 shadow-lg backdrop-blur-sm"
      >
        <div class="flex items-center px-3 py-1 text-zinc-300">
          <span>Copied</span>
          <Icon path={check} class="ml-2 h-4 w-4" strokeWidth={3} />
        </div>
      </div>
    {/if}
  </div>
</div>

{#if linkToCopy}
  <div class="mt-3 max-w-md" role="alert">
    <p class="pb-1.5 text-sm text-zinc-300">Couldn't copy the link. Copy it from here:</p>
    <input
      bind:this={linkInput}
      class="h-10 w-full rounded-lg bg-zinc-800/80 px-3 text-base text-white ring-peach-300 focus:ring-1 focus-visible:outline-none"
      aria-label="Event link"
      readonly
      value={linkToCopy}
      onfocus={(e) => e.currentTarget.select()}
    />
  </div>
{/if}

<!-- data-live: what comes before it never changes for an event, see service-worker.ts -->
<div data-live class="mt-6 flex w-full flex-col gap-8 md:flex-row md:gap-6">
  <div class="w-full shrink-0 md:w-[11.5rem]">
    <div>
      <h2 class="pb-2 font-semibold leading-none text-zinc-400">Respondents</h2>
      {#if nameFormOpen}
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <div
          class="fixed inset-0 z-10 bg-zinc-800/80"
          transition:fade={{ duration: 500, easing: expoInOut }}
          onclick={() => (nameFormOpen = false)}
        ></div>
        <div
          class="relative z-20 w-60 !overflow-hidden pb-4"
          transition:slide={{ duration: 100, easing: expoInOut }}
          onintrostart={() => (formClosed = new Promise((done) => (markFormClosed = done)))}
          onoutroend={() => markFormClosed()}
        >
          <div transition:fade={{ duration: 500, easing: expoInOut }}>
            <form class="mt-1 flex flex-col gap-2" onsubmit={submitName} novalidate>
              <Input
                bind:value={name}
                bind:ref={nameInput}
                className="border border-peach-300 rounded-lg shadow-xl shadow-black/20"
                placeholder="Your name"
                label="Your name"
              />
              <Input
                bind:value={password}
                className="border border-peach-300 rounded-lg shadow-xl shadow-black/20"
                placeholder="Password (optional)"
                label="Password (optional)"
                type="password"
              />
              <div role="alert" class="text-sm text-red-400 empty:hidden">
                {#if takenBy}{takenBy.name}
                  {takenBy.availability
                    ? 'has already answered.'
                    : 'is already on the list.'}{:else if nameError}{nameError}{/if}
              </div>
              {#if takenBy}
                {@const user = takenBy}
                <Button
                  onClick={() => edit(user)}
                  variant="secondary"
                  className="!whitespace-normal"
                >
                  {user.availability ? 'Edit' : 'Add'}
                  {user.name}'s times
                </Button>
              {/if}
              <Button variant={takenBy ? 'neutral' : 'secondary'} type="submit">Continue</Button>
            </form>
          </div>
        </div>
      {:else if users.length === 0 && !recording}
        <p class="text-sm text-zinc-400">No responses yet. Add yours or share the link.</p>
      {/if}
      <ul>
        {#each users as user}
          <li class="flex items-center gap-2 py-0.5">
            <span class="min-w-0 leading-5 [overflow-wrap:anywhere]">{user.name}</span>
            <div class="flex shrink-0 items-center gap-2">
              <div class="group relative">
                <button
                  class="relative block after:absolute after:-inset-x-2 after:-inset-y-1.5"
                  aria-label={`Edit ${user.name}'s availability`}
                  onclick={() => edit(user)}
                >
                  <Icon
                    path={pencil}
                    class="h-3.5 w-3.5 text-zinc-400 transition-colors hover:text-zinc-400/80"
                  />
                </button>
                <div
                  class="pointer-events-none absolute left-1/2 top-6 z-10 hidden -translate-x-1/2 whitespace-nowrap group-hover:block"
                >
                  <div
                    class="rounded-lg bg-zinc-700/75 px-2 py-1 text-sm text-zinc-300 shadow-lg backdrop-blur-sm animate-in fade-in slide-in-from-bottom-2"
                  >
                    Edit availability
                  </div>
                </div>
              </div>
              {#if user.availability}
                <div class="group relative">
                  <Icon path={check} class="h-4 w-4 text-green-500" strokeWidth={3} />
                  <div
                    class="pointer-events-none absolute left-1/2 top-6 z-10 hidden -translate-x-1/2 whitespace-nowrap group-hover:block"
                  >
                    <div
                      class="rounded-lg bg-zinc-700/75 px-2 py-1 text-sm text-zinc-300 shadow-lg backdrop-blur-sm animate-in fade-in slide-in-from-bottom-2"
                    >
                      Availability recorded
                    </div>
                  </div>
                </div>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    </div>
  </div>

  <div class="w-full min-w-0 flex-1" bind:this={results}>
    {#if users.length > 0}
      <div
        class="mb-3 ml-16 flex w-fit max-w-[calc(100%-4rem)] items-center gap-2 rounded-lg bg-white/10 px-2 py-1 text-sm tabular-nums tracking-widest text-zinc-300"
      >
        <span>0/{users.length}</span>
        <!-- the swatches shrink to fit when there are many people -->
        <div class="flex min-w-0">
          {#each shades as shade}
            <div
              class={[
                'h-6 w-6 min-w-0 border border-white/20',
                shades.length == 1
                  ? 'rounded-md'
                  : 'border-x-0 border-r-0 first:rounded-l-md first:border-l last:rounded-r-md last:border-l-0 last:border-r'
              ]}
              style="background: {shade}"
            ></div>
          {/each}
        </div>
        <span>{users.length}/{users.length}</span>
      </div>
    {/if}

    <!-- The actual stuff (yes, stuff) -->
    <DayTimeRange
      bind:this={dayTimeRange}
      {users}
      {recording}
      startTime={event.startTime}
      endTime={event.endTime}
      activeUserId={editing && (editing.id ?? 'new')}
      timeline={event.dateType === 'days'
        ? { type: 'days', days: event.days ?? [] }
        : { type: 'dates', dates: event.dates ?? [] }}
      timeZone={event.timeZone}
      visitor={data.visitor}
    />
  </div>
</div>

{#if editing && !nameFormOpen}
  <div
    class="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-700 bg-zinc-800"
    role="region"
    aria-label="Your times"
    data-recording-bar
    bind:clientHeight={barHeight}
    transition:fly={{ y: 80, duration: 150 }}
  >
    <div
      class="flex min-h-[4.25rem] flex-wrap items-center justify-between gap-2 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 md:container"
    >
      {#if discardThen}
        <p class="font-semibold">Discard changes?</p>
        <div class="flex shrink-0 gap-2">
          <Button onClick={() => (discardThen = null)} variant="neutral">Keep editing</Button>
          <Button onClick={discard} variant="red">Discard</Button>
        </div>
      {:else}
        <div class="min-w-0 flex-1">
          <p class="truncate font-semibold">{editing.name}'s times</p>
          {#if saveError}
            <p role="alert" class="text-sm text-red-400">{saveError}</p>
          {:else}
            <p class="text-sm text-zinc-400">Tap or drag to pick times.</p>
          {/if}
        </div>
        <div class="flex shrink-0 gap-2">
          <Button onClick={() => leaveEditing()} variant="neutral">Cancel</Button>
          <Button onClick={saveAvailability} variant="primary">
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </div>
      {/if}
    </div>
  </div>
{/if}
