/**
 * BigQuery Release Pulse - Frontend Logic
 */

document.addEventListener('DOMContentLoaded', () => {
    // State Variables
    let updates = [];
    let selectedIds = new Set();
    let activeFilterType = 'all';
    let searchQuery = '';
    let isFetching = false;

    // DOM Elements
    const btnRefresh = document.getElementById('btn-refresh');
    const iconRefresh = document.getElementById('icon-refresh');
    const cacheTimeText = document.getElementById('cache-time-text');
    const statusDot = document.getElementById('status-dot');
    
    const searchInput = document.getElementById('search-input');
    const typeFilters = document.getElementById('type-filters');
    const filterChips = document.querySelectorAll('.filter-chip');
    
    const btnSelectAll = document.getElementById('btn-select-all');
    const btnClearFilters = document.getElementById('btn-clear-filters');
    const resultsCount = document.getElementById('results-count');
    const releaseNotesGrid = document.getElementById('release-notes-grid');
    const emptyState = document.getElementById('empty-state');
    
    const selectionBar = document.getElementById('selection-bar');
    const selectionCount = document.getElementById('selection-count');
    const btnTweetSelected = document.getElementById('btn-tweet-selected');
    const btnClearSelection = document.getElementById('btn-clear-selection');
    
    const tweetModal = document.getElementById('tweet-modal');
    const modalClose = document.getElementById('btn-close-modal');
    const tweetTextarea = document.getElementById('tweet-textarea');
    const progressCircle = document.getElementById('progress-ring-circle');
    const charCountNumber = document.getElementById('char-count-number');
    const charWarning = document.getElementById('char-warning');
    const btnSimulateTweet = document.getElementById('btn-simulate-tweet');
    const btnPostX = document.getElementById('btn-post-x');
    
    const tweetsHistorySection = document.getElementById('tweets-history-section');
    const tweetsHistoryList = document.getElementById('tweets-history-list');
    const btnClearHistory = document.getElementById('btn-clear-history');
    
    const toastContainer = document.getElementById('toast-container');

    // ----------------------------------------------------
    // INITIALIZATION & FEED FETCHING
    // ----------------------------------------------------

    async function loadReleaseNotes(forceRefresh = false) {
        if (isFetching) return;
        isFetching = true;
        
        // UI states: Spinner and skeleton loading
        btnRefresh.disabled = true;
        iconRefresh.classList.add('spinning');
        showSkeletons();
        
        try {
            const response = await fetch(`/api/release-notes?refresh=${forceRefresh}`);
            const data = await response.json();
            
            if (!data.success) {
                throw new Error(data.error || 'Failed to fetch release notes.');
            }
            
            updates = data.updates || [];
            
            // Show warnings if fetch was partially successful but returned cache
            if (data.error_warning) {
                showToast(data.error_warning, 'warning');
            } else if (forceRefresh) {
                showToast('Release notes successfully refreshed!', 'success');
            }
            
            // Update last updated metadata
            updateStatusMetadata(data.last_updated, data.is_cached);
            
            // Clear selection on refresh
            selectedIds.clear();
            updateSelectionBar();
            
            // Render the items
            renderUpdates();
            
        } catch (error) {
            console.error('Error fetching updates:', error);
            showToast(`Error: ${error.message}`, 'danger');
            releaseNotesGrid.innerHTML = `
                <div class="empty-state">
                    <svg viewBox="0 0 24 24" class="empty-icon" style="color: var(--color-danger)"><path fill="currentColor" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>
                    <h3>Failed to load release notes</h3>
                    <p>${error.message}</p>
                    <button class="btn btn-secondary" onclick="window.location.reload()">Retry App Load</button>
                </div>
            `;
        } finally {
            isFetching = false;
            btnRefresh.disabled = false;
            iconRefresh.classList.remove('spinning');
        }
    }

    function updateStatusMetadata(isoString, isCached) {
        if (!isoString) {
            cacheTimeText.textContent = "Unknown sync status";
            statusDot.className = "status-indicator-dot stale";
            return;
        }
        
        const dateObj = new Date(isoString);
        const formatTime = dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        
        if (isCached) {
            cacheTimeText.textContent = `Syncing cached data (fetched at ${formatTime})`;
            statusDot.className = "status-indicator-dot stale";
        } else {
            cacheTimeText.textContent = `Live sync active (refreshed at ${formatTime})`;
            statusDot.className = "status-indicator-dot";
        }
    }

    function showSkeletons() {
        releaseNotesGrid.innerHTML = '';
        for (let i = 0; i < 6; i++) {
            releaseNotesGrid.innerHTML += `
                <div class="card skeleton-card">
                    <div class="skeleton-header">
                        <div class="skeleton-pill"></div>
                        <div class="skeleton-date"></div>
                    </div>
                    <div class="skeleton-body">
                        <div class="skeleton-line"></div>
                        <div class="skeleton-line"></div>
                        <div class="skeleton-line short"></div>
                    </div>
                </div>
            `;
        }
    }

    // ----------------------------------------------------
    // RENDERING & INTERACTIVE CARD EVENTS
    // ----------------------------------------------------

    function getFilteredUpdates() {
        return updates.filter(item => {
            // Filter by Badge Type
            const matchesType = activeFilterType === 'all' || 
                item.type.toLowerCase() === activeFilterType;
                
            // Search inside text content
            const searchTerms = searchQuery.toLowerCase().trim();
            const matchesSearch = !searchTerms || 
                item.text.toLowerCase().includes(searchTerms) ||
                item.date.toLowerCase().includes(searchTerms) ||
                item.type.toLowerCase().includes(searchTerms);
                
            return matchesType && matchesSearch;
        });
    }

    function renderUpdates() {
        const filtered = getFilteredUpdates();
        resultsCount.textContent = `Showing ${filtered.length} of ${updates.length} updates`;
        
        if (filtered.length === 0) {
            releaseNotesGrid.classList.add('hidden');
            emptyState.classList.remove('hidden');
            return;
        }
        
        emptyState.classList.add('hidden');
        releaseNotesGrid.classList.remove('hidden');
        
        releaseNotesGrid.innerHTML = '';
        
        filtered.forEach(item => {
            const isSelected = selectedIds.has(item.id);
            const badgeClass = `badge-${item.type.toLowerCase()}`;
            const cardClass = `card card-${item.type.toLowerCase()} ${isSelected ? 'selected' : ''}`;
            
            const card = document.createElement('div');
            card.className = cardClass;
            card.dataset.id = item.id;
            
            // Build card structure
            card.innerHTML = `
                <div class="card-select-overlay">
                    <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                        <path fill="currentColor" d="M21 7L9 19L3.5 13.5L4.91 12.09L9 16.17L19.59 5.59L21 7Z"/>
                    </svg>
                </div>
                <div class="card-meta-row">
                    <span class="badge ${badgeClass}">${item.type}</span>
                    <div class="card-date-wrapper">
                        <svg viewBox="0 0 24 24" class="card-date-icon" xmlns="http://www.w3.org/2000/svg">
                            <path fill="currentColor" d="M19,19H5V8H19M16,1V3H8V1H6V3H5C3.89,3 3,3.89 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V5C21,3.89 20.1,3 19,3H18V1M17,12H12V17H17V12Z"/>
                        </svg>
                        <span>${item.date}</span>
                    </div>
                </div>
                <div class="card-body">
                    ${item.html}
                </div>
                <div class="card-footer">
                    <button class="card-btn-tweet" data-id="${item.id}" title="Tweet this update">
                        <svg viewBox="0 0 24 24" class="tweet-btn-icon" xmlns="http://www.w3.org/2000/svg">
                            <path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                        </svg>
                        <span>Tweet</span>
                    </button>
                </div>
            `;
            
            // Add card listeners
            card.addEventListener('click', (e) => {
                // Prevent card toggle if they clicked on links or buttons inside the card
                if (e.target.closest('a') || e.target.closest('.card-btn-tweet')) return;
                
                toggleSelection(item.id);
            });
            
            // Bind inner tweet button
            const btnTweet = card.querySelector('.card-btn-tweet');
            btnTweet.addEventListener('click', (e) => {
                e.stopPropagation();
                openTweetComposer([item]);
            });
            
            releaseNotesGrid.appendChild(card);
        });
    }

    // ----------------------------------------------------
    // SELECTION SYSTEM
    // ----------------------------------------------------

    function toggleSelection(id) {
        if (selectedIds.has(id)) {
            selectedIds.delete(id);
        } else {
            selectedIds.add(id);
        }
        
        // Update DOM element visual class directly to avoid complete re-render
        const cardEl = releaseNotesGrid.querySelector(`[data-id="${id}"]`);
        if (cardEl) {
            cardEl.classList.toggle('selected');
        }
        
        updateSelectionBar();
    }

    function updateSelectionBar() {
        const count = selectedIds.size;
        selectionCount.textContent = count;
        selectionCount.style.transform = "scale(1.2)";
        setTimeout(() => selectionCount.style.transform = "scale(1)", 150);
        
        document.getElementById('selection-msg').textContent = count === 1 ? 'update selected' : 'updates selected';
        
        if (count > 0) {
            selectionBar.classList.add('active');
        } else {
            selectionBar.classList.remove('active');
        }
    }

    function selectAllVisible() {
        const filtered = getFilteredUpdates();
        const allSelected = filtered.every(item => selectedIds.has(item.id));
        
        if (allSelected) {
            // Deselect all visible
            filtered.forEach(item => selectedIds.delete(item.id));
        } else {
            // Select all visible
            filtered.forEach(item => selectedIds.add(item.id));
        }
        
        // Re-render to update classes
        renderUpdates();
        updateSelectionBar();
    }

    function clearSelection() {
        selectedIds.clear();
        renderUpdates();
        updateSelectionBar();
    }

    // ----------------------------------------------------
    // SEARCH & FILTER SYSTEM
    // ----------------------------------------------------

    // Debounce search input to prevent performance stuttering during typing
    let searchTimeout;
    searchInput.addEventListener('input', (e) => {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(() => {
            searchQuery = e.target.value;
            renderUpdates();
        }, 250);
    });

    filterChips.forEach(chip => {
        chip.addEventListener('click', () => {
            filterChips.forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            activeFilterType = chip.dataset.type;
            renderUpdates();
        });
    });

    btnClearFilters.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        activeFilterType = 'all';
        filterChips.forEach(c => c.classList.remove('active'));
        document.querySelector('[data-type="all"]').classList.add('active');
        renderUpdates();
    });

    // ----------------------------------------------------
    // TWEET COMPOSER SYSTEM
    // ----------------------------------------------------

    function openTweetComposer(selectedItems) {
        if (!selectedItems || selectedItems.length === 0) {
            showToast('No updates selected to compose tweet!', 'danger');
            return;
        }

        let draftText = '';
        if (selectedItems.length === 1) {
            const item = selectedItems[0];
            // Single update text template
            const truncatedText = truncate(item.text, 200);
            draftText = `Google Cloud #BigQuery Update [${item.date}]\n\n${item.type}: ${truncatedText}\n\nRead more details here: ${item.link || 'https://cloud.google.com/bigquery'}`;
        } else {
            // Multi-update aggregate text template
            draftText = `Google Cloud #BigQuery Updates Summary:\n\n`;
            selectedItems.forEach((item, index) => {
                if (index < 3) { // limit multi-list to top 3 to avoid extreme lengths
                    draftText += `• [${item.date}] ${item.type}: ${truncate(item.text, 50)}\n`;
                }
            });
            if (selectedItems.length > 3) {
                draftText += `• And ${selectedItems.length - 3} more updates...\n`;
            }
            draftText += `\nLatest details: https://cloud.google.com/bigquery`;
        }

        // Pre-fill composer
        tweetTextarea.value = draftText;
        updateCharCount();
        
        // Slide open modal
        tweetModal.classList.remove('hidden');
        tweetTextarea.focus();
    }

    function closeModal() {
        tweetModal.classList.add('hidden');
    }

    function truncate(str, maxLen) {
        if (str.length <= maxLen) return str;
        return str.slice(0, maxLen - 3) + '...';
    }

    // Circular character counter animations
    function updateCharCount() {
        const text = tweetTextarea.value;
        const count = text.length;
        const maxLength = 280;
        const remaining = maxLength - count;
        
        charCountNumber.textContent = remaining;
        
        // Progress ring math
        const radius = 14;
        const circumference = 2 * Math.PI * radius; // ~87.96
        const ratio = Math.min(count / maxLength, 1);
        const offset = circumference - (ratio * circumference);
        
        progressCircle.style.strokeDashoffset = offset;
        
        // Visual indicator colors based on length
        if (remaining < 0) {
            progressCircle.style.stroke = 'var(--color-danger)';
            charCountNumber.style.color = 'var(--color-danger)';
            charWarning.textContent = `Over limit by ${Math.abs(remaining)} characters!`;
            btnPostX.disabled = true;
            btnSimulateTweet.disabled = true;
        } else if (remaining <= 20) {
            progressCircle.style.stroke = 'var(--color-warning)';
            charCountNumber.style.color = 'var(--color-warning)';
            charWarning.textContent = '';
            btnPostX.disabled = false;
            btnSimulateTweet.disabled = false;
        } else {
            progressCircle.style.stroke = '#1d9bf0';
            charCountNumber.style.color = 'var(--text-secondary)';
            charWarning.textContent = '';
            btnPostX.disabled = false;
            btnSimulateTweet.disabled = false;
        }
    }

    // ----------------------------------------------------
    // POSTING & HISTORY SIMULATION
    // ----------------------------------------------------

    function postToX() {
        const text = tweetTextarea.value;
        if (text.length > 280) {
            showToast("Cannot post: Tweet text exceeds 280 characters limit.", "danger");
            return;
        }
        
        const encodedText = encodeURIComponent(text);
        const twitterUrl = `https://twitter.com/intent/tweet?text=${encodedText}`;
        
        // Open Web Intent
        window.open(twitterUrl, '_blank');
        
        // Add to simulated local log too since they performed the action
        saveSimulatedTweet(text, true);
        
        closeModal();
        showToast("Opened Twitter sharing tab!", "success");
    }

    function simulateTweetPost() {
        const text = tweetTextarea.value;
        if (text.length > 280) {
            showToast("Cannot simulate: Tweet exceeds 280 characters.", "danger");
            return;
        }
        
        saveSimulatedTweet(text, false);
        closeModal();
        showToast("Tweet simulation posted successfully!", "success");
    }

    function saveSimulatedTweet(text, actuallyOpenedX) {
        const newTweet = {
            id: Date.now().toString(),
            timestamp: new Date().toISOString(),
            text: text,
            opened_external: actuallyOpenedX
        };
        
        // Prepend to array
        let tweets = getSimulatedTweets();
        tweets.unshift(newTweet);
        localStorage.setItem('bq_simulated_tweets', JSON.stringify(tweets));
        
        renderTweetsHistory();
    }

    function getSimulatedTweets() {
        return JSON.parse(localStorage.getItem('bq_simulated_tweets')) || [];
    }

    function renderTweetsHistory() {
        const tweets = getSimulatedTweets();
        if (tweets.length === 0) {
            tweetsHistorySection.classList.add('hidden');
            return;
        }
        
        tweetsHistorySection.classList.remove('hidden');
        tweetsHistoryList.innerHTML = '';
        
        tweets.forEach(tweet => {
            const dateObj = new Date(tweet.timestamp);
            const formattedDate = dateObj.toLocaleString();
            const tag = tweet.opened_external ? 'Shared on X' : 'Simulated';
            const tagClass = tweet.opened_external ? 'badge-announcement' : 'badge-feature';
            
            const item = document.createElement('div');
            item.className = 'history-tweet-card';
            item.innerHTML = `
                <div class="history-tweet-meta">
                    <span>${formattedDate}</span>
                    <span class="badge ${tagClass}" style="font-size: 0.65rem; padding: 2px 6px;">${tag}</span>
                </div>
                <div class="history-tweet-text">${escapeHtml(tweet.text)}</div>
            `;
            tweetsHistoryList.appendChild(item);
        });
    }

    function clearHistory() {
        localStorage.removeItem('bq_simulated_tweets');
        renderTweetsHistory();
        showToast('Simulated tweet history cleared.', 'success');
    }

    function escapeHtml(unsafe) {
        return unsafe
             .replace(/&/g, "&amp;")
             .replace(/</g, "&lt;")
             .replace(/>/g, "&gt;")
             .replace(/"/g, "&quot;")
             .replace(/'/g, "&#039;");
    }

    // ----------------------------------------------------
    // TOAST NOTIFICATIONS SYSTEM
    // ----------------------------------------------------

    function showToast(message, type = 'success') {
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        
        toast.innerHTML = `
            <span>${message}</span>
            <button class="toast-close">&times;</button>
        `;
        
        // Close event
        toast.querySelector('.toast-close').addEventListener('click', () => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateX(50px)';
            setTimeout(() => toast.remove(), 200);
        });
        
        toastContainer.appendChild(toast);
        
        // Auto remove after 5 seconds
        setTimeout(() => {
            if (toast.parentElement) {
                toast.style.opacity = '0';
                toast.style.transform = 'translateX(50px)';
                setTimeout(() => toast.remove(), 200);
            }
        }, 5000);
    }

    // ----------------------------------------------------
    // BIND EVENT LISTENERS
    // ----------------------------------------------------

    btnRefresh.addEventListener('click', () => loadReleaseNotes(true));
    btnSelectAll.addEventListener('click', selectAllVisible);
    btnClearSelection.addEventListener('click', clearSelection);
    
    btnTweetSelected.addEventListener('click', () => {
        // Collect selected items
        const selected = updates.filter(item => selectedIds.has(item.id));
        openTweetComposer(selected);
    });

    modalClose.addEventListener('click', closeModal);
    
    // Close modal when clicking outside the card
    tweetModal.addEventListener('click', (e) => {
        if (e.target === tweetModal) closeModal();
    });

    tweetTextarea.addEventListener('input', updateCharCount);
    
    btnPostX.addEventListener('click', postToX);
    btnSimulateTweet.addEventListener('click', simulateTweetPost);
    btnClearHistory.addEventListener('click', clearHistory);

    // Initial page load
    loadReleaseNotes(false);
    renderTweetsHistory();
});
