import os
import re
import hashlib
import logging
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime
from bs4 import BeautifulSoup
from flask import Flask, jsonify, render_template, request

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')

app = Flask(__name__)

# Constants
FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_DURATION_SEC = 3600  # Cache feed for 1 hour by default

# Global Cache State
feed_cache = {
    "updates": None,
    "last_fetched": None,
    "feed_title": "BigQuery Release Notes"
}

def generate_update_id(date_str, type_str, text_content):
    """Generate a stable unique ID for an update based on its content."""
    hasher = hashlib.md5()
    hasher.update(f"{date_str}|{type_str}|{text_content}".encode('utf-8'))
    return hasher.hexdigest()

def fetch_and_parse_feed():
    """Fetch the BigQuery release notes XML feed and parse it into individual items."""
    logging.info(f"Fetching feed from {FEED_URL}")
    
    req = urllib.request.Request(
        FEED_URL,
        headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AntigravityReleasePulse/1.0'}
    )
    
    with urllib.request.urlopen(req, timeout=15) as response:
        xml_data = response.read()
        
    root = ET.fromstring(xml_data)
    namespaces = {'atom': 'http://www.w3.org/2005/Atom'}
    
    # Extract feed metadata
    title_el = root.find('atom:title', namespaces)
    feed_title = title_el.text if title_el is not None else "BigQuery - Release notes"
    
    entries = root.findall('atom:entry', namespaces)
    parsed_updates = []
    
    for entry in entries:
        # 1. Extract Date
        title_el = entry.find('atom:title', namespaces)
        date_str = title_el.text if title_el is not None else "Unknown Date"
        
        # 2. Extract Link
        link_el = entry.find("atom:link[@rel='alternate']", namespaces)
        if link_el is None:
            link_el = entry.find("atom:link", namespaces)
        entry_link = link_el.attrib.get('href', '') if link_el is not None else ''
        
        # 3. Extract Content
        content_el = entry.find('atom:content', namespaces)
        content_html = content_el.text if content_el is not None else ""
        
        # Parse the HTML content to break down updates by heading (e.g. Feature, Issue, Announcement)
        soup = BeautifulSoup(content_html, 'html.parser')
        
        current_type = None
        current_elements = []
        
        def commit_update(header_tag, elements):
            html_str = "".join(str(el) for el in elements).strip()
            if not html_str:
                return
            
            # Extract plain text representation
            text_soup = BeautifulSoup(html_str, 'html.parser')
            text_content = text_soup.get_text().strip()
            # Clean up whitespace
            text_content = re.sub(r'\s+', ' ', text_content)
            
            update_type = header_tag.get_text().strip() if header_tag else "Update"
            
            # Generate stable ID
            update_id = generate_update_id(date_str, update_type, text_content)
            
            parsed_updates.append({
                'id': update_id,
                'date': date_str,
                'type': update_type,
                'html': html_str,
                'text': text_content,
                'link': entry_link
            })

        for child in soup.contents:
            if child.name in ['h3', 'h4']:
                if current_elements or current_type:
                    commit_update(current_type, current_elements)
                current_type = child
                current_elements = []
            else:
                current_elements.append(child)
                
        if current_elements or current_type:
            commit_update(current_type, current_elements)
            
    return feed_title, parsed_updates

@app.route('/')
def index():
    """Render the homepage."""
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    """API endpoint to get release notes. Supports force refresh."""
    global feed_cache
    
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    now = datetime.now()
    
    is_cache_valid = (
        feed_cache["updates"] is not None and 
        feed_cache["last_fetched"] is not None and 
        (now - feed_cache["last_fetched"]).total_seconds() < CACHE_DURATION_SEC
    )
    
    if force_refresh or not is_cache_valid:
        try:
            feed_title, updates = fetch_and_parse_feed()
            feed_cache["updates"] = updates
            feed_cache["feed_title"] = feed_title
            feed_cache["last_fetched"] = now
            logging.info("Successfully fetched and updated release notes cache.")
        except Exception as e:
            logging.error(f"Error fetching release notes: {e}", exc_info=True)
            # If fetch fails but we have cached data, return cache with a warning
            if feed_cache["updates"] is not None:
                return jsonify({
                    'success': True,
                    'is_cached': True,
                    'error_warning': f"Failed to fetch fresh data: {str(e)}. Displaying cached data.",
                    'last_updated': feed_cache["last_fetched"].isoformat(),
                    'title': feed_cache["feed_title"],
                    'updates': feed_cache["updates"]
                })
            return jsonify({
                'success': False,
                'error': f"Failed to fetch release notes: {str(e)}"
            }), 500
            
    return jsonify({
        'success': True,
        'is_cached': not force_refresh,
        'last_updated': feed_cache["last_fetched"].isoformat(),
        'title': feed_cache["feed_title"],
        'updates': feed_cache["updates"]
    })

if __name__ == '__main__':
    # Start local Flask application
    app.run(debug=True, host='127.0.0.1', port=5000)
