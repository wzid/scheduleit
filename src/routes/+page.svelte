<script lang="ts">
  import Icon from '$lib/components/Icon.svelte';
  import { calendarPlus } from '$lib/icons';
  import Button from '$lib/components/Button.svelte';
  import Calendar from '$lib/components/Calendar.svelte';
  import TimeZonePicker from '$lib/components/TimeZonePicker.svelte';
  import DaySelector from '$lib/components/DaySelector.svelte';
  import Input from '$lib/components/Input.svelte';
  import Meta from '$lib/components/Meta.svelte';
  import Select from '$lib/components/Select.svelte';
  import TimeRangeSlider from '$lib/components/TimeRangeSlider.svelte';
  import { writable } from 'svelte/store';
  import { enhance } from '$app/forms';
  import { goto, preloadCode } from '$app/navigation';
  import { onMount } from 'svelte';
  import { answerOnce, submitter, type FieldErrors } from '$lib/form';
  import { toISO, type CalendarDate } from '$lib/time/calendarDates';
  import type { DayAbbreviation } from '$lib/constants';

  const dateTypes = ['Specific dates', 'Days of the week'];

  const dateType = writable(dateTypes[0]);
  const userTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const timeZone = writable(userTz);
  // the visitor's own zone can be missing from the list (UTC, or a newer city name)
  const timeZones = () => [...new Set([...Intl.supportedValuesOf('timeZone'), 'UTC', userTz])];
  const dates = writable<CalendarDate[]>([]);
  const days = writable<DayAbbreviation[]>([]);
  const timeRange = writable([9, 17]);
  let name = $state('');
  let id = $state('');

  // the next page, once this one has everything it needs
  onMount(() => {
    const preload = () => setTimeout(() => preloadCode('/e/new'), 500);
    if (document.readyState === 'complete') preload();
    else addEventListener('load', preload, { once: true });
  });

  const isDates = $derived($dateType === dateTypes[0]);

  const values = () => ({
    id,
    name,
    dateType: isDates ? 'dates' : 'days',
    timeZone: $timeZone,
    startTime: $timeRange[0],
    endTime: $timeRange[1],
    dates: $dates.map(toISO).sort(),
    days: $days
  });

  let errors = $state<FieldErrors<ReturnType<typeof values>>>({});

  const submit = submitter({
    values,
    onErrors: (next) => (errors = next),
    async onResult(result) {
      if (result.type === 'success' && result.data) {
        const { path, pageData } = result.data;
        await answerOnce(`${path}/__data.json`, pageData, () => goto(path));
      } else if (result.type === 'failure' && result.data?.error) {
        alert(result.data.error);
      } else if (result.type === 'error') {
        alert('An unexpected error occurred: ' + (result.error?.message ?? result.error));
      }
    }
  });

  // 24h to 12h
  function formatHour(hour: number) {
    if (hour === 24) return '11:59 PM';
    return `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;
  }
</script>

<Meta title="Plan a Meeting" />

<form use:enhance={submit} method="POST" class="space-y-6">
  <!-- Event name -->
  <div>
    <Input bind:value={name} size="lg" placeholder="Your event name..." label="Event name" />
    {#if errors.name}<p data-invalid class="invalid">{errors.name}</p>{/if}
  </div>
  <!-- Date type and time zone -->
  <div class="grid gap-6 sm:grid-cols-2">
    <div class="space-y-2">
      <h2>Date Type</h2>
      <Select title="Date Type" options={dateTypes} selected={dateType} />
    </div>
    <div class="space-y-2">
      <h2>Time Zone</h2>
      <TimeZonePicker selected={timeZone} {timeZones} />
      {#if errors.timeZone}<p data-invalid class="invalid">{errors.timeZone}</p>{/if}
    </div>
  </div>
  <div class="grid gap-6 sm:grid-cols-2">
    <!-- Dates available -->
    <div class="flex h-full flex-col gap-2">
      {#if isDates}
        <div>
          <h2>Dates Available</h2>
          <p class="text-sm text-zinc-400">What dates might work?</p>
        </div>
        {#if errors.dates?._errors}<p data-invalid class="invalid !-mt-2">
            {errors.dates?._errors[0]}
          </p>{/if}
        <Calendar className="w-full" value={dates} timeZone={$timeZone} />
      {:else}
        <div>
          <h2>Days Available</h2>
          <p class="text-sm text-zinc-400">What days might work?</p>
        </div>
        {#if errors.days?._errors}<p data-invalid class="invalid">
            {errors.days._errors[0]}
          </p>{/if}
        <DaySelector value={days} />
        <img
          alt="Stickman with a text bubble: That sounds like a great idea"
          class="mt-auto hidden self-end invert-[100%] sm:block"
          src="/images/stickman/2.png"
          draggable="false"
          width="215"
        />
      {/if}
    </div>
    <div>
      <!-- Time range -->
      <div class="mb-14 space-y-2">
        <div class="flex items-center justify-between">
          <div>
            <h2>Time Range</h2>
            <p class="text-sm text-zinc-400">What times might work?</p>
          </div>
          <span class="font-medium">{formatHour($timeRange[0])} - {formatHour($timeRange[1])}</span>
        </div>
        {#if errors.endTime}<p data-invalid class="invalid">{errors.endTime}</p>{/if}
        <TimeRangeSlider value={timeRange} />
      </div>
      <!-- Custom link -->
      <div class="space-y-2">
        <div>
          <h2>Custom Link</h2>
          <p class="text-sm text-zinc-400">
            scheduleit.now/e/{id.trim() || 'your-link'}
          </p>
        </div>
        <Input bind:value={id} placeholder="your-link (optional)" label="Custom link" />
        {#if errors.id}<p data-invalid class="invalid">{errors.id}</p>{/if}
      </div>
      <img
        alt="Stickman with a text bubble: Let's find a time to meet using scheduleit.now"
        class="!mt-2 hidden invert-[100%] sm:block"
        src="/images/stickman/1.png"
        draggable="false"
        width="275"
      />
    </div>
  </div>
  <!-- Submit -->
  <Button className="w-full" variant="secondary" type="submit">
    <Icon path={calendarPlus} class="mr-1.5 h-4 w-4" /> Create event
  </Button>
</form>
