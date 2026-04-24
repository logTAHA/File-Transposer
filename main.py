from flask import Flask, render_template, request, send_from_directory, jsonify
from flask_socketio import SocketIO, emit
from werkzeug.utils import secure_filename
from flaskwebgui import FlaskUI # این رو اضافه کن
import os

app = Flask(__name__)
app.config['SECRET_KEY'] = 'your-secret-key-here'
app.config['UPLOAD_FOLDER'] = 'shared_files'
app.config['MAX_CONTENT_LENGTH'] = 500 * 1024 * 1024  # 500MB max file size

os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)

socketio = SocketIO(app, cors_allowed_origins="*")

def get_files():
    files = []
    for filename in os.listdir(app.config['UPLOAD_FOLDER']):
        filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
        if os.path.isfile(filepath):
            files.append({
                'name': filename,
                'size': round(os.path.getsize(filepath) / 1024, 2)  # KB
            })
    return files

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/upload', methods=['POST'])
def upload():
    if 'file' not in request.files:
        return jsonify({'error': 'No file selected'}), 400
    
    files = request.files.getlist('file')

    if not files or files[0].filename == '':
        return jsonify({'error': 'No file selected'}), 400

    uploaded_files = []

    for file in files:
        filename = secure_filename(file.filename)
        filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
        file.save(filepath)

        file_info = {
            'name': filename,
            'size': round(os.path.getsize(filepath) / 1024, 2)
        }
        uploaded_files.append(file_info)

        socketio.emit('new_file', file_info)

    return jsonify({'success': True, 'files': uploaded_files})


@app.route('/delete/<filename>', methods=['DELETE'])
def delete_file(filename):
    try:
        filepath = os.path.join(app.config['UPLOAD_FOLDER'], secure_filename(filename))
        if os.path.exists(filepath):
            os.remove(filepath)
            print(f"File deleted: {filename}, broadcasting to all clients...")
            socketio.emit('file_deleted', {'name': filename}, namespace='/')
            return jsonify({'success': True})
        return jsonify({'error': 'File not found'}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/delete-all', methods=['DELETE'])
def delete_all():
    try:
        deleted_count = 0
        for filename in os.listdir(app.config['UPLOAD_FOLDER']):
            filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
            if os.path.isfile(filepath):
                os.remove(filepath)
                deleted_count += 1
        
        print(f"All files deleted ({deleted_count} files), broadcasting to all clients...")
        socketio.emit('all_files_deleted', {}, namespace='/')
        return jsonify({'success': True, 'count': deleted_count})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/download/<filename>')
def download(filename):
    return send_from_directory(app.config['UPLOAD_FOLDER'], filename, as_attachment=True)

@app.route('/api/files')
def api_files():
    return jsonify(get_files())

@socketio.on('connect')
def handle_connect():
    print(f'Client connected: {request.sid}')
    emit('init_files', get_files())

@socketio.on('disconnect')
def handle_disconnect():
    print(f'Client disconnected: {request.sid}')

if __name__ == '__main__':
    socketio.run(app, host='0.0.0.0', port=6577, debug=True, allow_unsafe_werkzeug=True)
