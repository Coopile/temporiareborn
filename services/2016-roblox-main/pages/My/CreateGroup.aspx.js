import { useRef, useState } from "react";
import { createUseStyles } from "react-jss";
import ActionButton from "../../components/actionButton";
import Robux from "../../components/catalogDetailsPage/components/robux";
import { createGroup } from "../../services/groups";

const useStyles = createUseStyles({
  input: {
    width: '100%',
  },
  buttonWrapper: {
    float: 'left',
  },
  createGroupContainer: {
    background: '#fff',
    padding: '4px 8px',
  },
});

const CreateGroupPage = props => {
  const [locked, setLocked] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const nameRef = useRef(null);
  const descRef = useRef(null);
  const iconRef = useRef(null);
  const s = useStyles();
  return <div className={'container ' + s.createGroupContainer}>
    <div className='row'>
      <div className='col-12 col-lg-8'>
        <div className='row'>
          <div className='col-12'>
            <h2>Create A Group</h2>
            {feedback && <p className='text-danger mb-2'>{feedback}</p>}
          </div>
        </div>
        <div className='row'>
          <div className='col-12'>
            <p className='ms-4 fw-600'>Name:</p>
            <input ref={nameRef} disabled={locked} type='text' autoComplete='off' className={s.input}></input>
          </div>
        </div>
        <div className='row mt-4'>
          <div className='col-12'>
            <p className='ms-4 fw-600'>Description:</p>
            <textarea ref={descRef} disabled={locked} rows={16} autoComplete='off' className={s.input}></textarea>
          </div>
        </div>
        <div className='row mt-4'>
          <div className='col-12'>
            <p className='ms-4 fw-600'>Emblem:</p>
            <input ref={iconRef} disabled={locked} type='file' id='upload-file'></input>
          </div>
        </div>
        <div className='row mt-0'>
          <div className='col-12'>
            <p>Creating a group costs <Robux inline={true}>100</Robux>. By clicking Purchase, your account will be charged <Robux inline={true}>100</Robux>.</p>
          </div>
        </div>
        <div className='row mt-4'>
          <div className='col-12'>
            <div className={s.buttonWrapper}>
              <ActionButton disabled={locked} label='Purchase' onClick={() => {
                if (locked) return;
                setFeedback(null);

                const name = nameRef.current?.value?.trim() || '';
                const description = descRef.current?.value || '';
                const iconInput = iconRef.current;
                const iconFile = iconInput?.files?.[0];

                if (!name) {
                  setFeedback('Enter a group name.');
                  return;
                }
                if (name.length > 50 || name.startsWith('%') || name.endsWith('%') ||
                    name.startsWith(' ') || name.endsWith(' ') || !/[a-zA-Z0-9]/.test(name)) {
                  setFeedback('Group names must be 1–50 characters and contain at least one letter or number. They cannot start or end with a space or %.');
                  return;
                }
                if (description.length > 1000) {
                  setFeedback('The group description cannot exceed 1,000 characters.');
                  return;
                }
                if (!iconFile) {
                  setFeedback('Choose an image for the group emblem.');
                  return;
                }
                if (!iconFile.type || !iconFile.type.startsWith('image/')) {
                  setFeedback('The group emblem must be an image file.');
                  return;
                }
                if (iconFile.size > 2 * 1024 * 1024) {
                  setFeedback('The group emblem must be 2 MB or smaller.');
                  return;
                }

                setLocked(true);
                createGroup({
                  name,
                  description,
                  iconElement: iconInput,
                }).then(d => {
                  window.location.href = `/My/Groups.aspx?gid=${d.id}`;
                }).catch(e => {
                  const data = e.response?.data;
                  const apiMessage = Array.isArray(data?.errors) ? data.errors[0]?.message : null;
                  setFeedback(apiMessage || data?.message || data?.detail || data?.title ||
                    (typeof data === 'string' ? data : null) || e.message ||
                    'Group creation failed. Please check the name, emblem, and Robux balance.');
                }).finally(() => {
                  setLocked(false);
                })
              }}></ActionButton>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
}

export default CreateGroupPage;